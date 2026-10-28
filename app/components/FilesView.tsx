"use client";

import { clientFetch } from "@/lib/client-requests";
import type { DriveFileSummary, ReadDriveFileResult } from "@/lib/drive-files";
import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";

async function responseError(response: Response) {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error ?? `Request failed with status ${response.status}`;
  } catch {
    return `Request failed with status ${response.status}`;
  }
}

function bytesLabel(size: number | null) {
  if (size === null) return "Size unavailable";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function whenLabel(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function typeLabel(file: DriveFileSummary) {
  const extension = file.name.match(/\.([^.]+)$/)?.[1]?.toUpperCase();
  return extension || file.mimeType.split("/").at(-1)?.toUpperCase() || "FILE";
}

export function FilesView({ canUpload }: { canUpload: boolean }) {
  const [files, setFiles] = useState<DriveFileSummary[]>([]);
  const [selected, setSelected] = useState<ReadDriveFileResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await clientFetch("/api/files", { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response));
      const body = (await response.json()) as { files: DriveFileSummary[] };
      setFiles(body.files);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to list Drive files.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const openFile = useCallback(async (file: DriveFileSummary) => {
    setBusy(true);
    try {
      const response = await clientFetch(`/api/files/${encodeURIComponent(file.id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response));
      setSelected((await response.json()) as ReadDriveFileResult);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to open that file.");
    } finally {
      setBusy(false);
    }
  }, []);

  const upload = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    const form = new FormData();
    form.set("file", file);
    form.set("operationId", crypto.randomUUID());
    try {
      const response = await clientFetch("/api/files", { method: "POST", body: form });
      if (!response.ok) throw new Error(await responseError(response));
      const saved = (await response.json()) as DriveFileSummary;
      await refresh();
      await openFile(saved);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to upload that file.");
    } finally {
      setBusy(false);
    }
  }, [openFile, refresh]);

  return (
    <section className="docs-page files-page">
      <aside className="docs-sidebar">
        <div className="docs-sidebar-head">
          <h1>Files</h1>
          <p>Durable assets in the managed Drive folder.</p>
        </div>
        <button className="add-card-button" disabled={busy || !canUpload} onClick={() => uploadRef.current?.click()} type="button">
          Upload file
        </button>
        {!canUpload ? <p className="files-mode-note">Switch Settings → Google services to Direct Google (advanced) to upload, download, or read arbitrary file bytes. Connector mode can still list and open files.</p> : null}
        <input className="files-upload-input" onChange={upload} ref={uploadRef} type="file" />
        {error ? <p className="files-error">{error}</p> : null}
        <div className="docs-list" aria-busy={loading}>
          {files.map((file) => (
            <button
              className="docs-list-item"
              data-active={selected?.file.id === file.id ? "true" : "false"}
              key={file.id}
              onClick={() => void openFile(file)}
              type="button"
            >
              <span className="docs-list-title">{file.name}</span>
              <span className="docs-list-meta"><em>{typeLabel(file)}</em>{whenLabel(file.modifiedAt)}</span>
            </button>
          ))}
          {!loading && files.length === 0 ? <p className="files-empty-list">No files saved yet.</p> : null}
        </div>
      </aside>
      <div className="docs-reader">
        {selected ? (
          <article className="docs-document" aria-busy={busy}>
            <header className="docs-document-head">
              <h2>{selected.file.name}</h2>
              <div className="docs-document-actions">
                <a href={selected.file.webViewLink} rel="noreferrer" target="_blank">Open in Drive</a>
              </div>
            </header>
            <p className="docs-document-meta">
              {typeLabel(selected.file)} · {bytesLabel(selected.file.size)} · Saved {whenLabel(selected.file.createdAt)}
              {selected.file.source ? ` · ${selected.file.source}` : ""}
            </p>
            {selected.file.sourceUrl ? (
              <p className="files-source">Source: <a href={selected.file.sourceUrl} rel="noreferrer" target="_blank">{selected.file.sourceUrl}</a></p>
            ) : null}
            {selected.note && selected.contents !== undefined ? <p className="files-mode-note">{selected.note}</p> : null}
            {selected.contents !== undefined ? <pre className="files-preview">{selected.contents}</pre> : (
              <div className="docs-native-empty"><p>{selected.note || "Preview this file in Google Drive."}</p></div>
            )}
          </article>
        ) : (
          <div className="docs-empty">
            <h2>{loading ? "Connecting to Google Drive" : "Your file library"}</h2>
            <p>Files created, downloaded, or promoted from Talk appear here. Select one to inspect it or open the original in Drive.</p>
          </div>
        )}
      </div>
    </section>
  );
}
