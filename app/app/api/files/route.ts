import { NextResponse } from "next/server";
import { listDriveFiles, saveDriveFile } from "@/lib/drive-files";
import { MAX_REMOTE_FILE_BYTES } from "@/lib/safe-download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams.get("q") ?? undefined;
    return NextResponse.json({ files: await listDriveFiles(query) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to list Drive files." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected a file upload." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file was attached." }, { status: 400 });
  if (file.size > MAX_REMOTE_FILE_BYTES) {
    return NextResponse.json(
      { error: `That file is larger than the ${MAX_REMOTE_FILE_BYTES / 1024 / 1024} MB limit.` },
      { status: 413 },
    );
  }
  try {
    const saved = await saveDriveFile({
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
      mimeType: file.type || undefined,
      source: "upload",
      operationId: typeof form.get("operationId") === "string" ? String(form.get("operationId")) : undefined,
    });
    return NextResponse.json(saved, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to save that Drive file." },
      { status: 400 },
    );
  }
}
