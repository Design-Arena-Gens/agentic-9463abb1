import { NextResponse } from "next/server";
import {
  appendDraft,
  ensureAgentLabel,
  getGmailClient,
  getMessageById,
  labelMessage,
  sendReply,
} from "@/lib/gmail";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { body, subject, mode = "send" } = await request.json().catch(() => ({}));

  if (!body || typeof body !== "string") {
    return NextResponse.json({ error: "Missing email body" }, { status: 400 });
  }

  try {
    const { id } = await context.params;
    const message = await getMessageById(id);
    if (!message) {
      return NextResponse.json({ error: "Email not found" }, { status: 404 });
    }

    const gmail = await getGmailClient();
    const labelId = await ensureAgentLabel(gmail);

    const replySubject =
      subject && typeof subject === "string"
        ? subject
        : message.subject.startsWith("Re:")
          ? message.subject
          : `Re: ${message.subject}`;

    const to = message.from;

    if (mode === "draft") {
      await appendDraft({
        gmail,
        threadId: message.threadId,
        to,
        subject: replySubject,
        body,
        messageId: message.messageIdHeader,
      });
    } else {
      await sendReply({
        gmail,
        threadId: message.threadId,
        to,
        subject: replySubject,
        body,
        messageId: message.messageIdHeader,
      });
    }

    await labelMessage({
      gmail,
      messageId: message.id,
      addLabelId: labelId,
      removeLabelIds: ["UNREAD"],
    });

    return NextResponse.json({
      status: mode === "draft" ? "drafted" : "sent",
    });
  } catch (error) {
    console.error("Failed to send email", error);
    return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
  }
}
