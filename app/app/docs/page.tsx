import { DriveLibraryView } from "@/components/DriveLibraryView";
import { readAssistantConfig } from "@/lib/config";
import { usesAgentGoogleConnectors } from "@/lib/connectors/google-runtime";

export const dynamic = "force-dynamic";

export default function DocsPage() {
  const directGoogle = !usesAgentGoogleConnectors();
  return (
    <DriveLibraryView
      assistantName={readAssistantConfig().name}
      initialDocuments={[]}
      canTrash={directGoogle}
      canManageFiles={directGoogle}
    />
  );
}
