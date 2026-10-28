import { NextResponse } from "next/server";
import { readDriveFile } from "@/lib/drive-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  try {
    const file = await readDriveFile(id);
    if (!file) return NextResponse.json({ error: "No such managed Drive file." }, { status: 404 });
    return NextResponse.json(file);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to read that Drive file." },
      { status: 500 },
    );
  }
}
