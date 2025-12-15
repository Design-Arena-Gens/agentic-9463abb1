import OpenAI from "openai";
import { env } from "./env";

let cachedClient: OpenAI | null = null;

const getClient = () => {
  if (!cachedClient) {
    cachedClient = new OpenAI({
      apiKey: env.openAiApiKey,
    });
  }
  return cachedClient;
};

const DEFAULT_MODEL = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

const parseJson = <T>(text: string): T => {
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    const fallback = text.match(/\{[\s\S]*\}/);
    if (fallback) {
      try {
        return JSON.parse(fallback[0]) as T;
      } catch {
        /* noop */
      }
    }
    throw new Error(`Failed to parse JSON response from OpenAI: ${error}`);
  }
};

export interface EmailAnalysis {
  intent: "auto_respond" | "requires_human";
  confidence: number;
  summary: string;
  tone: "positive" | "neutral" | "negative";
}

export async function analyzeEmail(content: string): Promise<EmailAnalysis> {
  const client = getClient();
  const response = await client.responses.create({
    model: DEFAULT_MODEL,
    input: [
      {
        role: "system",
        content:
          "You are an assistant that analyses email content to determine whether an AI should auto respond. Respond with JSON only.",
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: `Analyse the following email and respond with valid JSON containing fields: intent ("auto_respond" or "requires_human"), confidence (0-1 float), summary (concise sentence), tone ("positive" | "neutral" | "negative").

Email:
${content}`,
          },
        ],
      },
    ],
  });

  const output = response.output_text;
  if (!output) {
    throw new Error("OpenAI returned an empty analysis response");
  }
  return parseJson<EmailAnalysis>(output);
}

export interface DraftReplyOptions {
  emailSummary: string;
  originalEmail: string;
  persona: {
    name: string;
    role: string;
    style: string;
  };
}

export async function draftReply({
  emailSummary,
  originalEmail,
  persona,
}: DraftReplyOptions): Promise<string> {
  const client = getClient();
  const response = await client.responses.create({
    model: DEFAULT_MODEL,
    input: [
      {
        role: "system",
        content: `You help draft professional email replies. Stay concise, friendly, and follow the persona instructions.
Output plain text suitable for an email body.`,
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: `Persona:
- Name: ${persona.name}
- Role: ${persona.role}
- Style: ${persona.style}

Email summary: ${emailSummary}

Original email:
${originalEmail}`,
          },
        ],
      },
    ],
  });

  const output = response.output_text;
  if (!output) {
    throw new Error("OpenAI returned an empty draft");
  }
  return output.trim();
}

export async function refineReplyDraft({
  draft,
  feedback,
}: {
  draft: string;
  feedback: string;
}): Promise<string> {
  const client = getClient();
  const response = await client.responses.create({
    model: DEFAULT_MODEL,
    input: [
      {
        role: "system",
        content:
          "You edit email drafts in response to feedback from the human. Return the entire improved draft as plain text.",
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: `Original draft:
${draft}

Feedback:
${feedback}

Return the full updated draft.`,
          },
        ],
      },
    ],
  });

  const output = response.output_text;
  if (!output) {
    throw new Error("OpenAI returned an empty refinement");
  }
  return output.trim();
}
