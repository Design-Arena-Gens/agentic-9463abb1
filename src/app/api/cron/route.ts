import { NextResponse } from "next/server";
import { runEmailAgent } from "@/lib/agent";
import { env } from "@/lib/env";

async function execute(autoSend: boolean) {
  const result = await runEmailAgent({ autoSend, limit: 50 });
  return NextResponse.json(result);
}

export async function GET(request: Request) {
  const secret = request.headers.get("x-cron-secret") ?? new URL(request.url).searchParams.get("secret");

  if (env.cronSecret && env.cronSecret !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const autoSend = new URL(request.url).searchParams.get("mode") !== "draft";
  try {
    return await execute(autoSend);
  } catch (error) {
    console.error("Cron GET run failed", error);
    return NextResponse.json({ error: "Agent execution failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const secret =
    request.headers.get("x-cron-secret") ?? new URL(request.url).searchParams.get("secret");

  if (env.cronSecret && env.cronSecret !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { mode = "send" } = await request.json().catch(() => ({}));
  const autoSend = mode !== "draft";

  try {
    return await execute(autoSend);
  } catch (error) {
    console.error("Cron POST run failed", error);
    return NextResponse.json({ error: "Agent execution failed" }, { status: 500 });
  }
}

