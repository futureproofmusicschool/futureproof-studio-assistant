import { NextResponse } from "next/server";
import { setEventBackground } from "@/lib/events/background";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  try {
    const body = await request.json() as { enabled?: unknown };
    if (typeof body.enabled !== "boolean") throw new Error("Choose whether to enable background startup.");
    return NextResponse.json(await setEventBackground(body.enabled));
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not change background startup." }, { status: 400 }); }
}
