import dns from "node:dns/promises";
import type { IncomingHttpHeaders } from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";

export const MAX_REMOTE_FILE_BYTES = 25 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 30_000;

const BLOCKED_EXTENSIONS = new Set([
  ".app",
  ".bat",
  ".cmd",
  ".command",
  ".dmg",
  ".exe",
  ".jar",
  ".msi",
  ".pkg",
  ".ps1",
  ".sh",
]);

export type DownloadedFile = {
  bytes: Uint8Array;
  finalUrl: string;
  filename: string;
  mimeType: string;
};

function ipv4Number(address: string) {
  const pieces = address.split(".").map(Number);
  if (pieces.length !== 4 || pieces.some((piece) => !Number.isInteger(piece) || piece < 0 || piece > 255)) {
    return null;
  }
  return (((pieces[0] * 256 + pieces[1]) * 256 + pieces[2]) * 256 + pieces[3]) >>> 0;
}

function inIpv4Range(value: number, network: string, prefix: number) {
  const base = ipv4Number(network);
  if (base === null) return false;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (value & mask) === (base & mask);
}

/** Refuse every non-public address before a socket is opened. */
export function isPublicInternetAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) {
    const value = ipv4Number(address);
    if (value === null) return false;
    const blocked: Array<[string, number]> = [
      ["0.0.0.0", 8],
      ["10.0.0.0", 8],
      ["100.64.0.0", 10],
      ["127.0.0.0", 8],
      ["169.254.0.0", 16],
      ["172.16.0.0", 12],
      ["192.0.0.0", 24],
      ["192.0.2.0", 24],
      ["192.168.0.0", 16],
      ["198.18.0.0", 15],
      ["198.51.100.0", 24],
      ["203.0.113.0", 24],
      ["224.0.0.0", 4],
      ["240.0.0.0", 4],
    ];
    return !blocked.some(([network, prefix]) => inIpv4Range(value, network, prefix));
  }
  if (family === 6) {
    const normalized = address.toLowerCase();
    if (normalized === "::" || normalized === "::1") return false;
    if (/^f[cd]/.test(normalized) || /^fe[89ab]/.test(normalized)) return false;
    if (normalized.startsWith("2001:db8:")) return false;
    const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicInternetAddress(mapped[1]);
    const mappedHex = normalized.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const high = Number.parseInt(mappedHex[1], 16);
      const low = Number.parseInt(mappedHex[2], 16);
      return isPublicInternetAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
    }
    if (normalized.startsWith("ff")) return false;
    return true;
  }
  return false;
}

export function sanitizeInternetFilename(value: string) {
  const leaf = path.basename(value.replaceAll("\\", "/"))
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[/:*?"<>|]/g, "-")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 180);
  const safe = leaf || "download";
  if (BLOCKED_EXTENSIONS.has(path.extname(safe).toLowerCase())) {
    throw new Error("Executable and installer downloads are not allowed.");
  }
  return safe;
}

function contentDispositionFilename(value: string | undefined) {
  if (!value) return null;
  const encoded = value.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try { return decodeURIComponent(encoded.replace(/^"|"$/g, "")); } catch { /* use basic filename */ }
  }
  return value.match(/filename\s*=\s*"([^"]+)"/i)?.[1]
    ?? value.match(/filename\s*=\s*([^;]+)/i)?.[1]?.trim()
    ?? null;
}

function mimeType(value: string | undefined) {
  return value?.split(";", 1)[0].trim().toLowerCase() || "application/octet-stream";
}

function sniffMimeType(bytes: Uint8Array, declared: string) {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (starts(0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (Buffer.from(bytes.subarray(0, 6)).toString("ascii").match(/^GIF8[79]a$/)) return "image/gif";
  if (Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "RIFF" && Buffer.from(bytes.subarray(8, 12)).toString("ascii") === "WEBP") return "image/webp";
  return declared;
}

async function resolvePublicAddress(hostname: string) {
  if (hostname.toLowerCase() === "localhost") throw new Error("Local and private network URLs are not allowed.");
  const literalFamily = net.isIP(hostname);
  const addresses = literalFamily
    ? [{ address: hostname, family: literalFamily }]
    : await dns.lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => !isPublicInternetAddress(entry.address))) {
    throw new Error("Local and private network URLs are not allowed.");
  }
  return addresses[0];
}

async function requestOnce(url: URL, maxBytes: number): Promise<{
  status: number;
  headers: IncomingHttpHeaders;
  bytes: Uint8Array;
}> {
  const resolved = await resolvePublicAddress(url.hostname);
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        protocol: "https:",
        hostname: url.hostname,
        port: url.port ? Number(url.port) : 443,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        // A single address has already passed the public-network checks.
        // Disable Node's multi-address lookup contract for this pinned socket.
        family: resolved.family,
        servername: url.hostname,
        headers: {
          Accept: "*/*",
          "User-Agent": "Futureproof-Studio-Assistant/1.0",
        },
        lookup: (_hostname, _options, callback) => {
          callback(null, resolved.address, resolved.family as 4 | 6);
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const length = Number(response.headers["content-length"] ?? 0);
        if (Number.isFinite(length) && length > maxBytes) {
          response.destroy();
          reject(new Error(`That file is larger than the ${maxBytes / 1024 / 1024} MB limit.`));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            response.destroy(new Error(`That file is larger than the ${maxBytes / 1024 / 1024} MB limit.`));
            return;
          }
          chunks.push(Buffer.from(chunk));
        });
        response.on("end", () => resolve({ status, headers: response.headers, bytes: Buffer.concat(chunks) }));
        response.on("error", reject);
      },
    );
    request.setTimeout(REQUEST_TIMEOUT_MS, () => request.destroy(new Error("The download timed out.")));
    request.on("error", reject);
    request.end();
  });
}

function validatedUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("The download URL is not valid."); }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Downloads require a public HTTPS URL without embedded credentials.");
  }
  if (url.port && url.port !== "443") throw new Error("Downloads require the standard HTTPS port.");
  return url;
}

export async function downloadPublicFile(
  value: string,
  requestedName?: string,
  options: { maxBytes?: number } = {},
): Promise<DownloadedFile> {
  const maxBytes = options.maxBytes ?? MAX_REMOTE_FILE_BYTES;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 100 * 1024 * 1024) {
    throw new Error("The download size limit is invalid.");
  }
  let url = validatedUrl(value);
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    const response = await requestOnce(url, maxBytes);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;
      if (!location) throw new Error("The download redirected without a destination.");
      if (redirect === MAX_REDIRECTS) throw new Error("The download redirected too many times.");
      url = validatedUrl(new URL(location, url).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`The remote server refused the download (${response.status}).`);
    }
    if (!response.bytes.length) throw new Error("The downloaded file is empty.");
    const headerName = contentDispositionFilename(
      Array.isArray(response.headers["content-disposition"])
        ? response.headers["content-disposition"][0]
        : response.headers["content-disposition"],
    );
    const encodedUrlName = url.pathname.split("/").filter(Boolean).at(-1) ?? "download";
    let urlName = encodedUrlName;
    try { urlName = decodeURIComponent(encodedUrlName); } catch { /* retain the encoded path leaf */ }
    const filename = sanitizeInternetFilename(requestedName || headerName || urlName);
    const declaredMime = mimeType(
      Array.isArray(response.headers["content-type"])
        ? response.headers["content-type"][0]
        : response.headers["content-type"],
    );
    if (declaredMime === "text/html" && !/\.html?$/i.test(filename)) {
      throw new Error("That URL returned a web page instead of the requested file.");
    }
    const provenanceUrl = new URL(url);
    // Query strings frequently carry signed access tokens or tracking data.
    // They may be needed for the request but must not become durable metadata.
    provenanceUrl.search = "";
    provenanceUrl.hash = "";
    return {
      bytes: response.bytes,
      finalUrl: provenanceUrl.toString(),
      filename,
      mimeType: sniffMimeType(response.bytes, declaredMime),
    };
  }
  throw new Error("The download could not be completed.");
}
