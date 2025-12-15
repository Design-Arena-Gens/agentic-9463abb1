import { google, gmail_v1 } from "googleapis";
import { env } from "./env";

type GmailClient = gmail_v1.Gmail;

const LABEL_CACHE_TTL_MS = 1000 * 60;

let cachedLabelMap: {
  expiresAt: number;
  map: Record<string, gmail_v1.Schema$Label>;
} | null = null;

const decode = (data?: string | null): string => {
  if (!data) return "";
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf-8");
};

const extractBody = (payload?: gmail_v1.Schema$MessagePart): string => {
  if (!payload) return "";

  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return decode(payload.body.data);
  }

  if (payload.mimeType === "text/html" && payload.body?.data) {
    // fallback to plain text by stripping tags
    return decode(payload.body.data).replace(/<[^>]+>/g, " ");
  }

  if (payload.parts) {
    for (const part of payload.parts) {
      const result = extractBody(part);
      if (result.trim()) {
        return result;
      }
    }
  }

  if (payload.body?.data) {
    return decode(payload.body.data);
  }

  return "";
};

const getHeader = (payload: gmail_v1.Schema$MessagePart | undefined, name: string) => {
  const header = payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return header?.value ?? "";
};

async function getOAuthClient() {
  const client = new google.auth.OAuth2(
    env.googleClientId,
    env.googleClientSecret,
    env.googleRedirectUri,
  );

  client.setCredentials({
    refresh_token: env.googleRefreshToken,
  });

  return client;
}

export async function getGmailClient(): Promise<GmailClient> {
  const auth = await getOAuthClient();
  return google.gmail({ version: "v1", auth });
}

async function getLabelMap(gmail: GmailClient): Promise<Record<string, gmail_v1.Schema$Label>> {
  const now = Date.now();
  if (cachedLabelMap && cachedLabelMap.expiresAt > now) {
    return cachedLabelMap.map;
  }

  const { data } = await gmail.users.labels.list({ userId: "me" });
  const map: Record<string, gmail_v1.Schema$Label> = {};
  for (const label of data.labels ?? []) {
    if (label.id) {
      map[label.id] = label;
    }
  }
  cachedLabelMap = { map, expiresAt: now + LABEL_CACHE_TTL_MS };
  return map;
}

export interface ParsedGmailMessage {
  id: string;
  threadId: string;
  snippet: string;
  body: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  internalDate: string;
  messageIdHeader: string;
  legacyLabels: string[];
  labelNames: string[];
  raw: gmail_v1.Schema$Message;
}

export async function parseMessage(
  gmail: GmailClient,
  message: gmail_v1.Schema$Message,
): Promise<ParsedGmailMessage> {
  const labelMap = await getLabelMap(gmail);

  const body = extractBody(message.payload ?? undefined);
  const subject = getHeader(message.payload ?? undefined, "subject");
  const from = getHeader(message.payload ?? undefined, "from");
  const to = getHeader(message.payload ?? undefined, "to");
  const date = getHeader(message.payload ?? undefined, "date");
  const messageIdHeader = getHeader(message.payload ?? undefined, "message-id");

  const internalDateMs = message.internalDate ? Number(message.internalDate) : Date.now();
  const internalDate = new Date(internalDateMs).toISOString();

  const labelNames =
    message.labelIds?.map((id) => labelMap[id]?.name ?? id).filter(Boolean) ?? [];

  return {
    id: message.id ?? "",
    threadId: message.threadId ?? "",
    snippet: message.snippet ?? "",
    body,
    subject,
    from,
    to,
    date,
    internalDate,
    messageIdHeader,
    legacyLabels: message.labelIds ?? [],
    labelNames,
    raw: message,
  };
}

export async function listInboxMessages(
  limit = 20,
  query = "newer_than:7d",
): Promise<ParsedGmailMessage[]> {
  const gmail = await getGmailClient();
  const { data } = await gmail.users.messages.list({
    userId: "me",
    maxResults: limit,
    labelIds: ["INBOX"],
    q: query,
  });

  const messages = data.messages ?? [];
  if (messages.length === 0) return [];

  const fullMessages = await Promise.all(
    messages.map(async (message) => {
      if (!message.id) return null;
      const { data } = await gmail.users.messages.get({
        userId: "me",
        id: message.id,
        format: "full",
      });
      return parseMessage(gmail, data);
    }),
  );

  return fullMessages.filter(Boolean) as ParsedGmailMessage[];
}

export async function getMessageById(id: string): Promise<ParsedGmailMessage | null> {
  const gmail = await getGmailClient();
  try {
    const { data } = await gmail.users.messages.get({
      userId: "me",
      id,
      format: "full",
    });
    return parseMessage(gmail, data);
  } catch (error) {
    console.error("Failed to fetch message", id, error);
    return null;
  }
}

export async function ensureAgentLabel(gmail: GmailClient): Promise<string> {
  const labelMap = await getLabelMap(gmail);
  const existing = Object.values(labelMap).find(
    (label) => label.name?.toLowerCase() === env.gmailLabelName.toLowerCase(),
  );

  if (existing?.id) {
    return existing.id;
  }

  const { data } = await gmail.users.labels.create({
    userId: "me",
    requestBody: {
      name: env.gmailLabelName,
      labelListVisibility: "labelShow",
      messageListVisibility: "show",
    },
  });

  cachedLabelMap = null;
  return data.id ?? env.gmailLabelName;
}

const buildEmail = ({
  to,
  subject,
  body,
  inReplyTo,
  references,
}: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}) => {
  const headers = [
    `From: ${env.agentSenderEmail}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `In-Reply-To: ${inReplyTo ?? ""}`,
    `References: ${references ?? ""}`,
    "Content-Type: text/plain; charset=\"UTF-8\"",
    "Content-Transfer-Encoding: 7bit",
  ];

  return Buffer.from(`${headers.join("\r\n")}\r\n\r\n${body}`)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

export async function sendReply({
  gmail,
  threadId,
  to,
  subject,
  body,
  messageId,
}: {
  gmail: GmailClient;
  threadId: string;
  to: string;
  subject: string;
  body: string;
  messageId?: string;
}) {
  const raw = buildEmail({
    to,
    subject,
    body,
    inReplyTo: messageId,
    references: messageId,
  });

  await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw,
      threadId,
    },
  });
}

export async function appendDraft({
  gmail,
  threadId,
  to,
  subject,
  body,
  messageId,
}: {
  gmail: GmailClient;
  threadId: string;
  to: string;
  subject: string;
  body: string;
  messageId?: string;
}) {
  const raw = buildEmail({
    to,
    subject,
    body,
    inReplyTo: messageId,
    references: messageId,
  });

  await gmail.users.drafts.create({
    userId: "me",
    requestBody: {
      message: {
        threadId,
        raw,
      },
    },
  });
}

export async function labelMessage({
  gmail,
  messageId,
  addLabelId,
  removeLabelIds = [],
}: {
  gmail: GmailClient;
  messageId: string;
  addLabelId: string;
  removeLabelIds?: string[];
}) {
  await gmail.users.messages.modify({
    userId: "me",
    id: messageId,
    requestBody: {
      addLabelIds: [addLabelId],
      removeLabelIds,
    },
  });
}
