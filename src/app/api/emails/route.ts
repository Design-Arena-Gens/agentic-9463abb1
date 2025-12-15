import { NextResponse } from "next/server";
import { listInboxMessages } from "@/lib/gmail";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limit = Number(searchParams.get("limit") ?? "20");

  try {
    const messages = await listInboxMessages(Math.min(limit, 50));
    return NextResponse.json(
      messages.map((message) => ({
        id: message.id,
        threadId: message.threadId,
        subject: message.subject,
        from: message.from,
        to: message.to,
        snippet: message.snippet,
        body: message.body,
        date: message.date,
        internalDate: message.internalDate,
        labels: message.labelNames,
      })),
    );
  } catch (error) {
    console.error("Failed to list messages", error);
    return NextResponse.json(
      { error: "Failed to fetch inbox messages" },
      { status: 500 },
    );
  }
}

