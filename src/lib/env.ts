export const env = {
  get googleClientId(): string {
    const value = process.env.GOOGLE_CLIENT_ID;
    if (!value) throw new Error("Missing required environment variable: GOOGLE_CLIENT_ID");
    return value;
  },
  get googleClientSecret(): string {
    const value = process.env.GOOGLE_CLIENT_SECRET;
    if (!value) throw new Error("Missing required environment variable: GOOGLE_CLIENT_SECRET");
    return value;
  },
  get googleRefreshToken(): string {
    const value = process.env.GOOGLE_REFRESH_TOKEN;
    if (!value) throw new Error("Missing required environment variable: GOOGLE_REFRESH_TOKEN");
    return value;
  },
  get openAiApiKey(): string {
    const value = process.env.OPENAI_API_KEY;
    if (!value) throw new Error("Missing required environment variable: OPENAI_API_KEY");
    return value;
  },
  get agentSenderEmail(): string {
    const value = process.env.AGENT_SENDER_EMAIL;
    if (!value) throw new Error("Missing required environment variable: AGENT_SENDER_EMAIL");
    return value;
  },
  get googleRedirectUri(): string {
    return (
      process.env.GOOGLE_REDIRECT_URI ?? "https://developers.google.com/oauthplayground"
    );
  },
  get cronSecret(): string | undefined {
    return process.env.CRON_SECRET;
  },
  get gmailLabelName(): string {
    return process.env.GMAIL_LABEL_NAME ?? "AgenticAssistant";
  },
  get autoReplyConfidence(): number {
    return Number(process.env.AUTO_REPLY_CONFIDENCE ?? 0.8);
  },
};
