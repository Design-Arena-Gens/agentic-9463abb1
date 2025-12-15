import { NextResponse } from "next/server";
import { runEmailAgent } from "@/lib/agent";
import { env } from "@/lib/env";

export async function POST(request: Request) {
  const providedSecret =
    request.headers.get("x-cron-secret") ?? new URL(request.url).searchParams.get("secret");

  if (env.cronSecret && env.cronSecret !== providedSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { autoSend = true, limit = 25 } = await request.json().catch(() => ({}));

  try {
    const result = await runEmailAgent({ autoSend, limit });
    return NextResponse.json(result);
  } catch (error) {
    console.error("Agent run failed", error);
    return NextResponse.json({ error: "Agent execution failed" }, { status: 500 });
  }
}

