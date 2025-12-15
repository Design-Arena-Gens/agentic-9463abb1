import { NextResponse } from "next/server";
import { getMessageById } from "@/lib/gmail";
import { analyzeEmail, draftReply } from "@/lib/openai";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const body = await request.json().catch(() => ({}));
  const persona = body.persona ?? {
    name: "Inbox Assistant",
    role: "Executive Assistant",
    style: "Friendly, concise, helpful",
  };

  try {
    const { id } = await context.params;
    const message = await getMessageById(id);

    if (!message) {
      return NextResponse.json({ error: "Email not found" }, { status: 404 });
    }

    const analysis = await analyzeEmail(message.body || message.snippet);
    const draft = await draftReply({
      emailSummary: analysis.summary,
      originalEmail: message.body || message.snippet,
      persona,
    });

    return NextResponse.json({
      draft,
      analysis,
      metadata: {
        id: message.id,
        subject: message.subject,
        from: message.from,
        to: message.to,
        labels: message.labelNames,
      },
    });
  } catch (error) {
    console.error("Failed to draft reply", error);
    return NextResponse.json({ error: "Failed to create draft" }, { status: 500 });
  }
}
