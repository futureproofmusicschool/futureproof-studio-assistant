"use client";

import { useState } from "react";
import { DocsView } from "@/components/DocsView";
import { FilesView } from "@/components/FilesView";
import type { DocumentSummary } from "@/lib/documents";

type Props = {
  assistantName: string;
  initialDocuments: DocumentSummary[];
  canTrash: boolean;
  canManageFiles: boolean;
};

export function DriveLibraryView({ assistantName, initialDocuments, canTrash, canManageFiles }: Props) {
  const [section, setSection] = useState<"docs" | "files">("docs");
  return (
    <div className="drive-library">
      <div className="drive-library-tabs" role="tablist" aria-label="Drive library sections">
        <button aria-selected={section === "docs"} onClick={() => setSection("docs")} role="tab" type="button">Docs</button>
        <button aria-selected={section === "files"} onClick={() => setSection("files")} role="tab" type="button">Files</button>
      </div>
      <div className="drive-library-content">
        {section === "docs" ? (
          <DocsView assistantName={assistantName} initialDocuments={initialDocuments} loadOnMount canTrash={canTrash} />
        ) : <FilesView canUpload={canManageFiles} />}
      </div>
    </div>
  );
}
