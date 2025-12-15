import { NextResponse } from "next/server";
import { getMessageById } from "@/lib/gmail";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const message = await getMessageById(id);
    if (!message) {
      return NextResponse.json({ error: "Email not found" }, { status: 404 });
    }

    return NextResponse.json({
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
    });
  } catch (error) {
    console.error("Failed to fetch message", error);
    return NextResponse.json({ error: "Failed to fetch email" }, { status: 500 });
  }
}
