"use client";
import { clientFetch } from "@/lib/client-requests";

import { useEffect, useState } from "react";

/**
 * One line on the Talk setup screen telling the artist where manuals go. The
 * "upload UI" is a folder on their own machine; this exists so they know that.
 */
export function ReferencePanel() {
  const [docs, setDocs] = useState<string[] | null>(null);
  const [dataDirectory, setDataDirectory] = useState("");

  useEffect(() => {
    let active = true;
    void clientFetch("/api/settings", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { referenceDocs?: string[]; dataDirectory?: string }) => {
        if (active) {
          setDocs(Array.isArray(body.referenceDocs) ? body.referenceDocs : []);
          setDataDirectory(typeof body.dataDirectory === "string" ? body.dataDirectory : "");
        }
      })
      .catch(() => {
        if (active) setDocs(null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (docs === null) return null;

  return (
    <div className="reference-panel">
      <span className="composer-chip" data-warn="false">
        <span aria-hidden="true" />
        {docs.length === 0
          ? "Reference shelf empty"
          : `Reference shelf: ${docs.length} ${docs.length === 1 ? "document" : "documents"}`}
      </span>
      <p className="reference-panel-hint">
        {docs.length === 0
          ? `Ask the assistant to find an official manual, or drop PDF, docx, text, or markdown into ${dataDirectory || "your personal data folder"}/reference.`
          : `Searchable when you ask: ${docs.join(", ")}. Ask the assistant to find another official manual, or add one in ${dataDirectory || "your personal data folder"}/reference.`}
      </p>
    </div>
  );
}
