import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import path from "node:path";
import { google, type drive_v3 } from "googleapis";
import { usesAgentGoogleConnectors, callGoogleConnectorTool } from "@/lib/connectors/google-runtime";
import {
  connectorDriveFiles,
  ensureConnectorWorkspace,
} from "@/lib/connectors/google-workspace";
import { getAuthorizedGoogleClient } from "@/lib/google/auth";
import { GOOGLE_SCOPES } from "@/lib/google/config";
import { ensureStudioFolder, STUDIO_RESOURCE_PROPERTY } from "@/lib/google/workspace";
import { extractPdf } from "@/lib/pdf-text";
import { describeMidi } from "@/lib/midi/upload-analysis";
import { downloadPublicFile, MAX_REMOTE_FILE_BYTES, sanitizeInternetFilename } from "@/lib/safe-download";

const FILE_RESOURCE_TAG = "file-v1";
const OPERATION_PROPERTY = "fsaFileOperation";
const SHA_PROPERTY = "fsaSha256";
const SOURCE_PROPERTY = "fsaFileSource";
const DIRECT_REQUIRED =
  "Arbitrary Drive file uploads require Settings → Google services → Direct Google (advanced). The normal connector does not expose raw file bytes.";

const TEXT_EXTENSIONS = new Set([".css", ".csv", ".html", ".js", ".json", ".md", ".svg", ".txt"]);
const TEXT_MIME_TYPES = new Set([
  "application/json",
  "application/xml",
  "image/svg+xml",
  "text/css",
  "text/csv",
  "text/html",
  "text/javascript",
  "text/markdown",
  "text/plain",
  "text/xml",
]);
const EXECUTABLE_EXTENSIONS = new Set([".app", ".bat", ".cmd", ".command", ".dmg", ".exe", ".jar", ".msi", ".pkg", ".ps1", ".sh"]);
const EXECUTABLE_MIME_TYPES = new Set([
  "application/java-archive",
  "application/vnd.microsoft.portable-executable",
  "application/x-apple-diskimage",
  "application/x-dosexec",
  "application/x-msdownload",
  "application/x-msi",
  "application/x-sh",
]);
const MAX_AGENT_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_READ_BYTES = 25 * 1024 * 1024;
const MAX_PREVIEW_CHARS = 500 * 1024;
const FILE_FIELDS = "id,name,mimeType,size,webViewLink,webContentLink,createdTime,modifiedTime,md5Checksum,description,appProperties,parents,trashed";

export type DriveFileSource = "assistant" | "download" | "upload";

export type DriveFileSummary = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  webViewLink: string;
  createdAt: string;
  modifiedAt: string;
  checksum: string | null;
  source: DriveFileSource | null;
  sourceUrl: string | null;
  readable: boolean;
};

export type SaveDriveFileInput = {
  name: string;
  mimeType?: string;
  bytes: Uint8Array;
  source: DriveFileSource;
  sourceUrl?: string;
  operationId?: string;
};

export type ReadDriveFileResult = {
  file: DriveFileSummary;
  contents?: string;
  note?: string;
};

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function operationHash(operationId: string | undefined, digest: string) {
  return createHash("sha256").update(`${operationId?.trim() || randomUUID()}\0${digest}`).digest("hex");
}

function quoteDriveQuery(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function sourceUrlFromDescription(description: string | null | undefined) {
  return description?.match(/^Source URL: (https:\/\/\S+)$/m)?.[1] ?? null;
}

function isReadable(name: string, mimeType: string) {
  return TEXT_MIME_TYPES.has(mimeType) || TEXT_EXTENSIONS.has(path.extname(name).toLowerCase()) ||
    mimeType === "application/pdf" || /\.(pdf|mid|midi)$/i.test(name);
}

function normalizeSource(value: string | null | undefined): DriveFileSource | null {
  return value === "assistant" || value === "download" || value === "upload" ? value : null;
}

function directSummary(file: drive_v3.Schema$File): DriveFileSummary {
  if (!file.id) throw new Error("Google Drive returned a file without an id.");
  return {
    id: file.id,
    name: file.name || "Untitled file",
    mimeType: file.mimeType || "application/octet-stream",
    size: file.size && Number.isSafeInteger(Number(file.size)) ? Number(file.size) : null,
    webViewLink: file.webViewLink || `https://drive.google.com/open?id=${file.id}`,
    createdAt: file.createdTime || new Date().toISOString(),
    modifiedAt: file.modifiedTime || file.createdTime || new Date().toISOString(),
    checksum: file.appProperties?.[SHA_PROPERTY] || file.md5Checksum || null,
    source: normalizeSource(file.appProperties?.[SOURCE_PROPERTY]),
    sourceUrl: sourceUrlFromDescription(file.description),
    readable: isReadable(file.name || "", file.mimeType || ""),
  };
}

function connectorSummary(file: ReturnType<typeof connectorDriveFiles>[number]): DriveFileSummary {
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    size: null,
    webViewLink: file.webViewLink || `https://drive.google.com/open?id=${file.id}`,
    createdAt: file.createdTime || new Date().toISOString(),
    modifiedAt: file.modifiedTime || file.createdTime || new Date().toISOString(),
    checksum: null,
    source: null,
    sourceUrl: null,
    readable: false,
  };
}

function normalizeMimeType(name: string, requested?: string) {
  const supplied = requested?.split(";", 1)[0].trim().toLowerCase();
  if (supplied) return supplied;
  const extension = path.extname(name).toLowerCase();
  const byExtension: Record<string, string> = {
    ".css": "text/css", ".csv": "text/csv", ".gif": "image/gif", ".html": "text/html",
    ".jpeg": "image/jpeg", ".jpg": "image/jpeg", ".js": "text/javascript", ".json": "application/json",
    ".md": "text/markdown", ".mid": "audio/midi", ".midi": "audio/midi", ".pdf": "application/pdf",
    ".png": "image/png", ".svg": "image/svg+xml", ".txt": "text/plain", ".webp": "image/webp",
    ".wav": "audio/wav", ".mp3": "audio/mpeg", ".zip": "application/zip",
  };
  return byExtension[extension] || "application/octet-stream";
}

function validateFile(name: string, bytes: Uint8Array) {
  const safeName = sanitizeInternetFilename(name);
  if (EXECUTABLE_EXTENSIONS.has(path.extname(safeName).toLowerCase())) {
    throw new Error("Executable and installer files are not allowed.");
  }
  if (!bytes.length) throw new Error("The file is empty.");
  if (
    (bytes[0] === 0x4d && bytes[1] === 0x5a) ||
    (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) ||
    (bytes[0] === 0xcf && bytes[1] === 0xfa && bytes[2] === 0xed && bytes[3] === 0xfe) ||
    (bytes[0] === 0xfe && bytes[1] === 0xed && bytes[2] === 0xfa && bytes[3] === 0xcf)
  ) throw new Error("Executable and installer files are not allowed.");
  if (bytes.byteLength > MAX_REMOTE_FILE_BYTES) {
    throw new Error(`That file is larger than the ${MAX_REMOTE_FILE_BYTES / 1024 / 1024} MB limit.`);
  }
  return safeName;
}

async function directDrive() {
  const auth = await getAuthorizedGoogleClient([GOOGLE_SCOPES.driveFile]);
  return google.drive({ version: "v3", auth });
}

async function findOperationFile(drive: drive_v3.Drive, folderId: string, operation: string) {
  const response = await drive.files.list({
    q: [
      `'${quoteDriveQuery(folderId)}' in parents`,
      "trashed = false",
      `appProperties has { key='${STUDIO_RESOURCE_PROPERTY}' and value='${FILE_RESOURCE_TAG}' }`,
      `appProperties has { key='${OPERATION_PROPERTY}' and value='${operation}' }`,
    ].join(" and "),
    spaces: "drive",
    pageSize: 10,
    fields: `files(${FILE_FIELDS})`,
  });
  const files = response.data.files ?? [];
  if (files.length > 1) throw new Error("Google Drive contains duplicate files for one save operation.");
  return files[0] ?? null;
}

export async function saveDriveFile(input: SaveDriveFileInput): Promise<DriveFileSummary> {
  if (usesAgentGoogleConnectors()) throw new Error(DIRECT_REQUIRED);
  const name = validateFile(input.name, input.bytes);
  const mimeType = normalizeMimeType(name, input.mimeType);
  if (EXECUTABLE_MIME_TYPES.has(mimeType)) throw new Error("Executable and installer files are not allowed.");
  const digest = sha256(input.bytes);
  const operation = operationHash(input.operationId, digest);
  const folder = await ensureStudioFolder();
  const drive = await directDrive();
  let file = await findOperationFile(drive, folder.folderId, operation);
  if (file) {
    if (file.appProperties?.[SHA_PROPERTY] !== digest) {
      throw new Error("That save operation was already used for different file contents.");
    }
    return directSummary(file);
  }

  const description = [
    input.sourceUrl ? `Source URL: ${input.sourceUrl}` : null,
    `Saved by Futureproof Studio Assistant: ${new Date().toISOString()}`,
    `SHA-256: ${digest}`,
  ].filter(Boolean).join("\n");

  try {
    file = (await drive.files.create({
      requestBody: {
        name,
        parents: [folder.folderId],
        description,
        appProperties: {
          [STUDIO_RESOURCE_PROPERTY]: FILE_RESOURCE_TAG,
          [OPERATION_PROPERTY]: operation,
          [SHA_PROPERTY]: digest,
          [SOURCE_PROPERTY]: input.source,
        },
      },
      media: { mimeType, body: Readable.from(Buffer.from(input.bytes)) },
      fields: FILE_FIELDS,
    })).data;
  } catch (error) {
    const recovered = await findOperationFile(drive, folder.folderId, operation).catch(() => null);
    if (!recovered) throw error;
    file = recovered;
  }
  return directSummary(file);
}

export async function saveDriveTextFile(input: {
  name: string;
  content: string;
  mimeType?: string;
  operationId?: string;
}) {
  const bytes = Buffer.from(input.content, "utf8");
  if (!input.content) throw new Error("A file needs content.");
  if (bytes.byteLength > MAX_AGENT_TEXT_BYTES) throw new Error("Generated text files are limited to 2 MB.");
  const extension = path.extname(input.name).toLowerCase();
  if (!TEXT_EXTENSIONS.has(extension)) {
    throw new Error(`Generated text files must use one of: ${Array.from(TEXT_EXTENSIONS).join(", ")}.`);
  }
  return saveDriveFile({
    name: input.name,
    bytes,
    mimeType: input.mimeType,
    source: "assistant",
    operationId: input.operationId,
  });
}

export async function downloadFileToDrive(input: { url: string; name?: string; operationId?: string }) {
  const downloaded = await downloadPublicFile(input.url, input.name);
  return saveDriveFile({
    name: downloaded.filename,
    bytes: downloaded.bytes,
    mimeType: downloaded.mimeType,
    source: "download",
    sourceUrl: downloaded.finalUrl,
    operationId: input.operationId,
  });
}

export async function listDriveFiles(query?: string): Promise<DriveFileSummary[]> {
  const wanted = query?.trim().toLowerCase();
  if (usesAgentGoogleConnectors()) {
    const { host, workspace } = await ensureConnectorWorkspace();
    const result = await callGoogleConnectorTool(host, "drive", "google_drive_list_folder", {
      url: workspace.folderUrl,
      top_k: 1000,
    });
    return connectorDriveFiles(result)
      .filter((file) => !file.mimeType.startsWith("application/vnd.google-apps."))
      .map(connectorSummary)
      .filter((file) => !wanted || file.name.toLowerCase().includes(wanted))
      .sort((left, right) => right.modifiedAt.localeCompare(left.modifiedAt));
  }

  const folder = await ensureStudioFolder();
  const drive = await directDrive();
  const files: drive_v3.Schema$File[] = [];
  let pageToken: string | undefined;
  do {
    const response = await drive.files.list({
      q: [
        `'${quoteDriveQuery(folder.folderId)}' in parents`,
        "trashed = false",
        `appProperties has { key='${STUDIO_RESOURCE_PROPERTY}' and value='${FILE_RESOURCE_TAG}' }`,
      ].join(" and "),
      spaces: "drive",
      pageSize: 100,
      pageToken,
      orderBy: "modifiedTime desc",
      fields: `nextPageToken,files(${FILE_FIELDS})`,
    });
    files.push(...(response.data.files ?? []));
    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);
  return files.map(directSummary).filter((file) => !wanted || file.name.toLowerCase().includes(wanted));
}

export async function readDriveFile(id: string): Promise<ReadDriveFileResult | null> {
  if (usesAgentGoogleConnectors()) {
    const files = await listDriveFiles();
    const file = files.find((entry) => entry.id === id);
    return file ? { file, note: "Open this file in Google Drive. Raw byte retrieval is unavailable through the selected connector." } : null;
  }
  const folder = await ensureStudioFolder();
  const drive = await directDrive();
  let metadata: drive_v3.Schema$File;
  try {
    metadata = (await drive.files.get({ fileId: id, fields: FILE_FIELDS })).data;
  } catch (error) {
    const status = Number((error as { code?: unknown }).code);
    if (status === 404) return null;
    throw error;
  }
  if (metadata.trashed || !metadata.parents?.includes(folder.folderId) || metadata.appProperties?.[STUDIO_RESOURCE_PROPERTY] !== FILE_RESOURCE_TAG) {
    return null;
  }
  const file = directSummary(metadata);
  if (!file.readable) return { file, note: "This binary file is stored safely in Drive, but it has no text preview." };
  if ((file.size ?? 0) > MAX_READ_BYTES) return { file, note: "This file is too large to preview in Studio Assistant." };
  const response = await drive.files.get({ fileId: id, alt: "media" }, { responseType: "arraybuffer" });
  const bytes = new Uint8Array(response.data as ArrayBuffer);
  let contents: string;
  if (file.mimeType === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const parsed = await extractPdf(bytes);
    contents = parsed.text?.trim() || "[PDF has no extractable text]";
  } else if (/\.(mid|midi)$/i.test(file.name) || file.mimeType === "audio/midi") {
    contents = describeMidi(bytes);
  } else {
    contents = Buffer.from(bytes).toString("utf8");
  }
  if (contents.length > MAX_PREVIEW_CHARS) {
    return { file, contents: contents.slice(0, MAX_PREVIEW_CHARS), note: "Preview truncated; open the original in Drive for the complete file." };
  }
  return { file, contents };
}

export { DIRECT_REQUIRED };
