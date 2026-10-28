import { NextResponse } from "next/server";
import { eventStatus, runEvents } from "@/lib/events/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await runEvents(new URL(request.url).searchParams.get("scan") === "1");
    return NextResponse.json(eventStatus());
  } catch (error) {
    const busy = error instanceof Error && /busy|already running/.test(error.message);
    return NextResponse.json({ error: busy ? "Event discovery is already running. Check back shortly." : "Event discovery could not run. Check Settings for the Google connection and Gemini key." }, { status: busy ? 409 : 500 });
  }
}
