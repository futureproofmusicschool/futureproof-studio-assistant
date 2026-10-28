// Custom Next server for the studio assistant app.
//
// Why this exists: the Talk tab was designed to have the browser connect
// straight to Gemini Live with a short-lived ephemeral token. That API surface
// does not work for this Live model right now (POST /v1alpha/auth_tokens mints
// a token, but the Live socket rejects it: "API key not valid" as ?key= and
// "unregistered callers" as ?access_token=, and liveConnectConstraints is not a
// recognised field). So the socket is relayed here instead, which keeps the
// GEMINI_API_KEY on the server and keeps port 3017 the only server. Swap back
// to direct-with-token when Google ships working ephemeral tokens for Live.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const next = require("next");
const { WebSocket, WebSocketServer } = require("ws");
// Next bundles its own copy of this module for the route handlers, so it holds
// no in-memory state: every write goes straight to disk.
const conversation = require("./lib/conversation-store.js");
const { claimServerBeforePreparing } = require("./lib/server-startup.js");

const PORT = Number(process.env.PORT || 3017);
const HOST = "127.0.0.1";
const APP_ORIGIN = `http://${HOST}:${PORT}`;
const ALLOWED_HOSTS = new Set([`${HOST}:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]);
const ALLOWED_ORIGINS = new Set([APP_ORIGIN, `http://localhost:${PORT}`, `http://[::1]:${PORT}`]);
const dev = process.env.NODE_ENV !== "production";
const REPO_ROOT = path.join(__dirname, "..");
const { defaultDataRoot, parseEnv } = require("./lib/runtime/config.js");
const DATA_ROOT = defaultDataRoot();
const CONTACT_LOCK_DIR = path.join(DATA_ROOT, "google", "contact-locks");
const PROCESS_STARTED_AT = Date.now() - process.uptime() * 1000;
const ENV_PATH = path.join(DATA_ROOT, ".env");
const GEMINI_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

function isLoopbackAddress(value) {
  const address = String(value || "").toLowerCase();
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function allowedHost(request) {
  return ALLOWED_HOSTS.has(String(request.headers.host || "").trim().toLowerCase());
}

function allowedOrigin(request, required = false) {
  const value = request.headers.origin;
  if (!value) return !required;
  try {
    const origin = new URL(value);
    return (
      !origin.username &&
      !origin.password &&
      origin.pathname === "/" &&
      !origin.search &&
      !origin.hash &&
      ALLOWED_ORIGINS.has(origin.origin)
    );
  } catch {
    return false;
  }
}

function allowedLocalRequest(request, options = {}) {
  return (
    isLoopbackAddress(request.socket?.remoteAddress) &&
    allowedHost(request) &&
    allowedOrigin(request, options.requireOrigin === true)
  );
}

function rejectHttp(response) {
  response.writeHead(403, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "close",
  });
  response.end('{"error":"Studio Assistant only accepts requests from this machine."}\n');
}

function rejectUpgrade(socket) {
  socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  socket.destroy();
}

function processIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function cleanupDeadContactLocks() {
  fs.mkdirSync(CONTACT_LOCK_DIR, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(CONTACT_LOCK_DIR, 0o700);
  } catch {
    // Some filesystems do not expose Unix permission bits.
  }

  const barrierToken = crypto.randomUUID();
  const barrierPath = path.join(
    CONTACT_LOCK_DIR,
    `startup-${process.pid}-${barrierToken}.barrier`,
  );
  const barrier = {
    version: 1,
    pid: process.pid,
    token: barrierToken,
    createdAt: new Date().toISOString(),
  };
  const descriptor = fs.openSync(barrierPath, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(descriptor, `${JSON.stringify(barrier)}\n`, "utf8");
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }

    const entries = fs.readdirSync(CONTACT_LOCK_DIR, { withFileTypes: true });

    // Barrier names are unique and never reused. Remove barriers left by dead
    // startup processes while our own barrier keeps route handlers from
    // creating a replacement account lock during the cleanup below.
    for (const entry of entries) {
      const barrierMatch = entry.name.match(/^startup-([0-9]+)-[a-f0-9-]+\.barrier$/);
      if (!entry.isFile() || !barrierMatch || entry.name === path.basename(barrierPath)) continue;
      const otherBarrierPath = path.join(CONTACT_LOCK_DIR, entry.name);
      let otherBarrier = null;
      let otherStats;
      try {
        otherStats = fs.statSync(otherBarrierPath);
        const parsed = JSON.parse(fs.readFileSync(otherBarrierPath, "utf8"));
        if (
          parsed?.version === 1 &&
          Number.isInteger(parsed.pid) &&
          typeof parsed.token === "string" && parsed.token.length > 0 &&
          typeof parsed.createdAt === "string" && !Number.isNaN(Date.parse(parsed.createdAt))
        ) otherBarrier = parsed;
      } catch (error) {
        if (error.code === "ENOENT") continue;
        if (!(error instanceof SyntaxError)) throw error;
      }

      const filenamePid = Number(barrierMatch[1]);
      const reusedCurrentPid =
        otherBarrier?.pid === process.pid &&
        Date.parse(otherBarrier.createdAt) < PROCESS_STARTED_AT - 1_000;
      const deadOwner =
        filenamePid === process.pid ||
        !processIsAlive(filenamePid) ||
        (otherBarrier && (reusedCurrentPid || !processIsAlive(otherBarrier.pid)));
      const abandonedIncomplete =
        !otherBarrier && otherStats && Date.now() - otherStats.mtimeMs >= 5_000;
      if (!deadOwner && !abandonedIncomplete) continue;

      try {
        fs.unlinkSync(otherBarrierPath);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }

    for (const entry of entries) {
      if (!entry.isFile() || !/^[a-f0-9]{64}\.lock$/.test(entry.name)) continue;
      const lockPath = path.join(CONTACT_LOCK_DIR, entry.name);
      let source;
      let stats;
      try {
        source = fs.readFileSync(lockPath, "utf8");
        stats = fs.statSync(lockPath);
      } catch (error) {
        if (error.code === "ENOENT") continue;
        throw error;
      }

      let lock = null;
      try {
        const parsed = JSON.parse(source);
        if (
          parsed?.version === 1 &&
          Number.isInteger(parsed.pid) &&
          typeof parsed.token === "string" && parsed.token.length > 0 &&
          typeof parsed.createdAt === "string" && !Number.isNaN(Date.parse(parsed.createdAt))
        ) lock = parsed;
      } catch {
        // An interrupted exclusive-open/write is handled by the age check below.
      }

      const reusedCurrentPid =
        lock?.pid === process.pid && Date.parse(lock.createdAt) < PROCESS_STARTED_AT - 1_000;
      const deadOwner = lock && (reusedCurrentPid || !processIsAlive(lock.pid));
      const abandonedIncomplete = !lock && Date.now() - stats.mtimeMs >= 5_000;
      if (!deadOwner && !abandonedIncomplete) continue;

      // The startup barrier prevents a route handler from replacing this path
      // between validation and unlink. The re-read also protects against an
      // already-running process that acquired just before the barrier appeared.
      try {
        const currentSource = fs.readFileSync(lockPath, "utf8");
        const currentStats = fs.statSync(lockPath);
        if (
          currentSource === source &&
          currentStats.ino === stats.ino &&
          currentStats.mtimeMs === stats.mtimeMs
        ) {
          fs.unlinkSync(lockPath);
        }
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
  } finally {
    try {
      fs.unlinkSync(barrierPath);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}

function loadApiKey() {
  try {
    return parseEnv(fs.readFileSync(ENV_PATH, "utf8")).GEMINI_API_KEY || "";
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return "";
  }
}

function safeGeminiDetail(value) {
  const raw = String(value || "")
    .replace(/AIza[A-Za-z0-9_-]{20,}/g, "[redacted API key]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw) return "";

  try {
    const parsed = JSON.parse(raw);
    const detail = parsed?.error?.message || parsed?.message || parsed?.error?.status;
    if (typeof detail === "string" && detail.trim()) return safeGeminiDetail(detail);
  } catch {
    // WebSocket close reasons are often plain text rather than JSON.
  }

  return raw.slice(0, 500);
}

function reportGeminiFailure(browser, message) {
  const safeMessage = safeGeminiDetail(message) || "Gemini Live closed the connection without an explanation.";
  console.error(`Gemini Live session rejected: ${safeMessage}`);
  if (browser.readyState === WebSocket.OPEN) {
    browser.send(JSON.stringify({ relayError: safeMessage }));
  }
}

/**
 * A voice call's turns, persisted here rather than in the browser.
 *
 * The relay sees every frame anyway, and it survives the tab closing
 * mid-sentence, so this is the one place that can promise the conversation is
 * on disk. Fragments arrive piecemeal and overlap, hence mergeTranscriptText.
 */
function createVoiceRecorder() {
  let pendingUserTyped = "";
  let pendingUserVoice = "";
  let pendingAssistantTranscript = "";
  let pendingAssistantModel = "";

  const flush = () => {
    const turns = [];

    if (pendingUserTyped.trim()) turns.push({ role: "user", mode: "text", text: pendingUserTyped });
    if (pendingUserVoice.trim()) turns.push({ role: "user", mode: "voice", text: pendingUserVoice });

    // Prefer the spoken transcription; the modelTurn text parts are a fallback
    // for the rare turn that carries text without transcription.
    const assistant = pendingAssistantTranscript.trim() || pendingAssistantModel.trim();
    if (assistant) turns.push({ role: "assistant", mode: "voice", text: assistant });

    pendingUserTyped = "";
    pendingUserVoice = "";
    pendingAssistantTranscript = "";
    pendingAssistantModel = "";

    if (turns.length > 0) {
      try {
        conversation.appendTurns(turns);
      } catch (error) {
        console.error("Could not persist voice turns:", error.message);
      }
    }
  };

  return {
    /** Frames the browser sends up. */
    fromBrowser(frame) {
      const typed = frame?.realtimeInput?.text;
      if (typeof typed === "string" && typed.trim()) {
        pendingUserTyped = conversation.mergeTranscriptText(pendingUserTyped, typed);
      }
      // clientContent is only ever seeding (prior thread turns replayed into a
      // fresh Live session). Persisting it would double the thread on every call.
      if (frame?.clientContent) {
        console.log(`Live seeding: ${frame.clientContent.turns?.length ?? 0} prior turns (not persisted)`);
      }
    },

    /** Frames Gemini sends down. */
    fromUpstream(frame) {
      const content = frame?.serverContent;
      if (!content) return;

      const heard = content.inputTranscription?.text;
      if (typeof heard === "string" && heard) {
        pendingUserVoice = conversation.mergeTranscriptText(pendingUserVoice, heard);
      }

      const spoken = content.outputTranscription?.text;
      if (typeof spoken === "string" && spoken) {
        pendingAssistantTranscript = conversation.mergeTranscriptText(pendingAssistantTranscript, spoken);
      }

      for (const part of content.modelTurn?.parts ?? []) {
        if (typeof part.text === "string" && part.text) {
          pendingAssistantModel = conversation.mergeTranscriptText(pendingAssistantModel, part.text);
        }
      }

      if (content.turnComplete) flush();
    },

    /** Whatever was mid-sentence when the socket died still belongs on disk. */
    flush,
  };
}

function parseFrame(data) {
  try {
    return JSON.parse(data.toString());
  } catch {
    return null;
  }
}

const activeRecorders = new Set();
function relay(browser) {
  const apiKey = loadApiKey();

  if (!apiKey) {
    browser.send(JSON.stringify({ relayError: "GEMINI_API_KEY is missing from the personal data .env file." }));
    browser.close(1011, "Missing API key");
    return;
  }

  const upstream = new WebSocket(`${GEMINI_URL}?key=${encodeURIComponent(apiKey)}`);
  const pending = [];
  const recorder = createVoiceRecorder();
  activeRecorders.add(recorder);

  browser.on("message", (data, isBinary) => {
    const frame = parseFrame(data);
    if (frame?.studioEnd === true) {
      recorder.flush();
      browser.send(JSON.stringify({ relayFlushed: true }));
      return;
    }
    // Audio chunks are the overwhelming majority of frames; skip parsing them.
    if (frame && !frame.realtimeInput?.audio) recorder.fromBrowser(frame);

    if (upstream.readyState === WebSocket.OPEN) {
      upstream.send(data, { binary: isBinary });
    } else if (upstream.readyState === WebSocket.CONNECTING) {
      // The client sends `setup` the moment its socket opens, which can beat
      // the upstream handshake. Hold those frames instead of dropping them.
      pending.push([data, isBinary]);
    }
  });

  browser.on("close", () => {
    recorder.flush();
    activeRecorders.delete(recorder);
    if (upstream.readyState < WebSocket.CLOSING) upstream.close(1000, "Browser disconnected");
  });

  browser.on("error", (error) => {
    console.error("Talk browser socket error:", error.message);
  });

  upstream.on("open", () => {
    for (const [data, isBinary] of pending.splice(0)) upstream.send(data, { binary: isBinary });
  });

  // Gemini Live flags its JSON frames as binary; forward them untouched and let
  // the browser parse.
  upstream.on("message", (data, isBinary) => {
    const frame = parseFrame(data);
    if (frame) recorder.fromUpstream(frame);
    if (browser.readyState === WebSocket.OPEN) browser.send(data, { binary: isBinary });
  });

  upstream.on("error", (error) => {
    reportGeminiFailure(browser, `Gemini Live connection failed: ${error.message}`);
  });

  upstream.on("close", (code, reason) => {
    recorder.flush();
    const detail = safeGeminiDetail(reason.toString());

    // The client classifies closes to decide whether to reconnect (an expired
    // resumption handle is recoverable, a bad argument is not), so the real
    // code and reason have to survive the hop. Close reasons are capped at 123
    // bytes on the wire and the words that matter ("session expired", "invalid
    // argument", "too large") come first, so truncate from the end.
    if (code !== 1000 && !detail) {
      reportGeminiFailure(browser, `Gemini rejected the session with WebSocket code ${code} and no explanation.`);
    } else if (code !== 1000) {
      console.error(`Gemini Live closed (code ${code}): ${detail}`);
    }

    if (browser.readyState === WebSocket.OPEN) {
      const safeCode = code >= 1000 && code <= 4999 && code !== 1005 && code !== 1006 ? code : 1011;
      browser.close(safeCode, (detail || "Gemini session ended").slice(0, 110));
    }
  });
}

/**
 * The conversation has no session end any more, so nothing else would ever ask
 * the bookkeeper to read it. Check on boot and hourly; the route is idempotent
 * and only files days that are already over, so a quiet check costs nothing.
 */
function scheduleFiling() {
  const runFiling = async () => {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/api/conversation/file?auto=1`, { method: "POST" });
      const body = await response.json();
      if (body.filed?.length) console.log(`Filed into memory: ${body.filed.join(", ")}`);
    } catch (error) {
      console.error("Could not run the daily filing:", error.message);
    }
  };

  // A little after boot, so the first request is not competing with startup.
  setTimeout(runFiling, 30_000).unref?.();
  setInterval(runFiling, 60 * 60 * 1000).unref?.();
  let researchRunning = false;
  const finalizeResearch = async () => {
    if (researchRunning) return;
    researchRunning = true;
    try { await fetch(`${APP_ORIGIN}/api/chat/research`, { method: "POST", signal: AbortSignal.timeout(300_000) }); }
    catch { console.error("Research finalization will retry on the next check."); }
    finally { researchRunning = false; }
  };
  setTimeout(finalizeResearch, 35_000).unref?.();
  setInterval(finalizeResearch, 60_000).unref?.();

  // Schedule on the server, independent of browser tabs. The worker's private
  // receipts and process lock handle restarts, sleep, and manual scan overlap.
  let eventsRunning = false;
  const checkEvents = async () => {
    if (eventsRunning) return;
    eventsRunning = true;
    try {
      await fetch(`${APP_ORIGIN}/api/events/run`, { method: "POST", signal: AbortSignal.timeout(900_000) });
    } catch { console.error("Event discovery will retry on the next background check."); }
    finally { eventsRunning = false; }
  };
  setTimeout(checkEvents, 40_000).unref?.();
  setInterval(checkEvents, 5 * 60_000).unref?.();
}

async function main() {
  execFileSync(process.execPath, [path.join(REPO_ROOT, "scripts", "init-data.mjs")], {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
  cleanupDeadContactLocks();

  let app = null;
  let handle = null;

  const server = http.createServer((request, response) => {
    if (!allowedLocalRequest(request)) {
      rejectHttp(response);
      return;
    }
    if (!handle) {
      response.writeHead(503, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": "1",
        Connection: "close",
      });
      response.end('{"app":"futureproof-studio-assistant","protocol":1,"status":"starting"}\n');
      return;
    }
    handle(request, response);
  });

  const talkSockets = new WebSocketServer({ noServer: true });
  talkSockets.on("connection", relay);

  server.on("upgrade", (request, socket, head) => {
    if (!allowedLocalRequest(request, { requireOrigin: true })) {
      rejectUpgrade(socket);
      return;
    }

    if (!app || !handle) {
      socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      socket.destroy();
      return;
    }

    const pathname = new URL(request.url, "http://localhost").pathname;

    if (pathname === "/api/talk/ws") {
      talkSockets.handleUpgrade(request, socket, head, (ws) => {
        talkSockets.emit("connection", ws);
      });
      return;
    }

    // Everything else (Next's HMR socket in dev) stays with Next.
    if (dev) {
      app.getUpgradeHandler()(request, socket, head);
      return;
    }

    socket.destroy();
  });

  await claimServerBeforePreparing(server, {
    port: PORT,
    host: HOST,
    prepare: async () => {
      app = next({ dev, dir: __dirname });
      await app.prepare();
      handle = app.getRequestHandler();
    },
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const recorder of activeRecorders) recorder.flush();
    for (const socket of talkSockets.clients) socket.close(1001, "Server stopping");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  console.log(`The app is listening at ${APP_ORIGIN}`);
  scheduleFiling();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
