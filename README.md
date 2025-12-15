# Inbox Copilot

Inbox Copilot is a full-stack Next.js application that monitors your Gmail inbox, drafts AI-powered responses, and can automatically reply to simple emails on your behalf.

## Features

- OAuth-based Gmail integration using refresh tokens
- Inbox dashboard for reviewing recent threads
- One-click AI draft generation with OpenAI
- Manual send or save-as-draft actions
- Autonomous agent that classifies incoming messages and auto-replies when confidence is high
- Vercel-ready API endpoints for cron-triggered monitoring

## Prerequisites

1. **Google Cloud project**
   - Enable the Gmail API
   - Create OAuth credentials (Desktop or Web)
   - Generate a refresh token with `https://mail.google.com/` scope (use the OAuth playground or your own flow)

2. **OpenAI account**
   - Create an API key with access to `gpt-4o-mini` (or adjust `OPENAI_MODEL`)

3. **Node.js** 20+

## Local Setup

```bash
npm install
npm run dev
```

Create a `.env.local` file based on the template below.

```bash
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://developers.google.com/oauthplayground
GOOGLE_REFRESH_TOKEN=...
AGENT_SENDER_EMAIL=you@example.com
OPENAI_API_KEY=sk-...
CRON_SECRET=super-secret-string
GMAIL_LABEL_NAME=AgenticAssistant
AUTO_REPLY_CONFIDENCE=0.85
```

- `AUTO_REPLY_CONFIDENCE` controls the minimum confidence score (0-1) required before auto-replying.
- `CRON_SECRET` protects the cron endpoint. Provide it in the `x-cron-secret` header when triggering `/api/agent/run` or `/api/cron`.
- `GMAIL_LABEL_NAME` is automatically created and applied to processed messages.

## Deployment

1. Create the environment variables in Vercel (`vercel env pull` / `vercel env add`).
2. Deploy:

```bash
vercel deploy --prod --yes --token $VERCEL_TOKEN --name agentic-9463abb1
```

3. Configure a Vercel Cron Job to hit `https://agentic-9463abb1.vercel.app/api/cron` with the `x-cron-secret` header.

## API Reference

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/emails?limit=25` | GET | List recent inbox messages |
| `/api/emails/:id` | GET | Fetch a specific message |
| `/api/emails/:id/draft` | POST | Generate an AI draft reply |
| `/api/emails/:id/send` | POST | Send or save a draft (`mode` = `send` or `draft`) |
| `/api/agent/run` | POST | Run the autonomous agent once (`autoSend` boolean) |
| `/api/cron` | GET/POST | Cron-friendly endpoint (honours `CRON_SECRET`) |

## Safety Controls

- Every processed email is labeled in Gmail to avoid duplicate actions.
- Auto-send is gated by the AI confidence score.
- Draft-only mode lets you review responses before sending.
- The activity log within the UI surfaces all agent actions.

