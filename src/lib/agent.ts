import {
  appendDraft,
  ensureAgentLabel,
  getGmailClient,
  labelMessage,
  listInboxMessages,
  ParsedGmailMessage,
  sendReply,
} from "./gmail";
import { env } from "./env";
import { analyzeEmail, draftReply } from "./openai";

export interface AgentAction {
  messageId: string;
  threadId: string;
  subject: string;
  from: string;
  action: "drafted" | "sent" | "skipped";
  reason?: string;
  summary?: string;
  confidence?: number;
}

export interface AgentRunResult {
  labelId: string;
  processed: AgentAction[];
  errors: { messageId: string; error: string }[];
}

const isAlreadyProcessed = (message: ParsedGmailMessage, labelName: string) =>
  message.labelNames.some((name) => name.toLowerCase() === labelName.toLowerCase());

const extractReplyAddress = (from: string) => {
  const match = from.match(/<(.*)>/);
  if (match) return match[1];
  return from;
};

export async function runEmailAgent({
  limit = 25,
  autoSend = true,
}: {
  limit?: number;
  autoSend?: boolean;
} = {}): Promise<AgentRunResult> {
  const gmail = await getGmailClient();
  const labelId = await ensureAgentLabel(gmail);
  const labelName = env.gmailLabelName;

  const messages = await listInboxMessages(limit);
  const processed: AgentAction[] = [];
  const errors: { messageId: string; error: string }[] = [];

  for (const message of messages) {
    if (!message.id) continue;

    if (isAlreadyProcessed(message, labelName)) {
      processed.push({
        messageId: message.id,
        threadId: message.threadId,
        subject: message.subject,
        from: message.from,
        action: "skipped",
        reason: "Already processed",
      });
      continue;
    }

    try {
      const analysis = await analyzeEmail(message.body || message.snippet);

      if (analysis.intent !== "auto_respond" || analysis.confidence < env.autoReplyConfidence) {
        processed.push({
          messageId: message.id,
          threadId: message.threadId,
          subject: message.subject,
          from: message.from,
          action: "skipped",
          reason: "Low confidence or requires human review",
          summary: analysis.summary,
          confidence: analysis.confidence,
        });
        continue;
      }

      const replyBody = await draftReply({
        emailSummary: analysis.summary,
        originalEmail: message.body || message.snippet,
        persona: {
          name: "Inbox Assistant",
          role: "Executive Assistant",
          style: "Friendly, concise, helpful",
        },
      });

      const to = extractReplyAddress(message.from);

      if (autoSend) {
        await sendReply({
          gmail,
          threadId: message.threadId,
          to,
          subject: message.subject.startsWith("Re:") ? message.subject : `Re: ${message.subject}`,
          body: replyBody,
          messageId: message.messageIdHeader,
        });
        processed.push({
          messageId: message.id,
          threadId: message.threadId,
          subject: message.subject,
          from: message.from,
          action: "sent",
          summary: analysis.summary,
          confidence: analysis.confidence,
        });
      } else {
        await appendDraft({
          gmail,
          threadId: message.threadId,
          to,
          subject: message.subject.startsWith("Re:") ? message.subject : `Re: ${message.subject}`,
          body: replyBody,
          messageId: message.messageIdHeader,
        });
        processed.push({
          messageId: message.id,
          threadId: message.threadId,
          subject: message.subject,
          from: message.from,
          action: "drafted",
          summary: analysis.summary,
          confidence: analysis.confidence,
        });
      }

      await labelMessage({
        gmail,
        messageId: message.id,
        addLabelId: labelId,
        removeLabelIds: ["UNREAD"],
      });
    } catch (error) {
      errors.push({
        messageId: message.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return {
    labelId,
    processed,
    errors,
  };
}
