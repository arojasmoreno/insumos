import { NextResponse } from "next/server";
import { sendAlertEmail } from "@/lib/alerts";

// Calls this route from a cron job (for example every day at 08:00):
// GET /api/alertas?token=ALERTS_TOKEN
async function handle(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token") ?? req.headers.get("x-alerts-token") ?? "";
  const expected = process.env.ALERTS_TOKEN ?? "";
  if (!expected || token !== expected) {
    return NextResponse.json({ ok: false, error: "Token no válido. Configura ALERTS_TOKEN." }, { status: 403 });
  }
  const result = await sendAlertEmail();
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}

export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
