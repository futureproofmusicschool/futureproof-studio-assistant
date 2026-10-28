import { NextResponse } from "next/server";
import { dismissEvent, eventStatus, saveEventPreferences } from "@/lib/events/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  try { return NextResponse.json(eventStatus(), { headers: { "Cache-Control": "no-store" } }); }
  catch { return NextResponse.json({ error: "Event discovery state could not be read. It was left untouched." }, { status: 500 }); }
}

export async function PUT(request: Request) {
  try { return NextResponse.json(await saveEventPreferences(await request.json())); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save event settings." }, { status: 400 }); }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json() as { dismissId?: unknown };
    if (typeof body.dismissId !== "string") throw new Error("Choose a suggested event to hide.");
    return NextResponse.json(await dismissEvent(body.dismissId));
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not hide that event." }, { status: 400 }); }
}
