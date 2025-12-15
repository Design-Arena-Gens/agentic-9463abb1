'use client';

import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";
import { formatDistanceToNow } from "date-fns";

interface EmailSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  snippet: string;
  body: string;
  date: string;
  internalDate: string;
  labels: string[];
}

interface DraftResponse {
  draft: string;
  analysis: {
    intent: string;
    confidence: number;
    summary: string;
    tone: string;
  };
}

const fetcher = (url: string) =>
  fetch(url).then(async (res) => {
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      throw new Error(payload.error ?? "Request failed");
    }
    return res.json();
  });

const formatSender = (raw: string) => {
  const match = raw.match(/(.*)<(.*)>/);
  if (match) {
    return `${match[1].trim()} (${match[2].trim()})`;
  }
  return raw;
};

const confidenceLabel = (confidence: number | undefined) => {
  if (confidence === undefined) return "N/A";
  if (confidence > 0.85) return "High";
  if (confidence > 0.6) return "Medium";
  return "Low";
};

const toneBadgeStyles: Record<string, string> = {
  positive: "bg-emerald-100 text-emerald-700",
  neutral: "bg-zinc-100 text-zinc-700",
  negative: "bg-rose-100 text-rose-700",
};

export default function AgentDashboard() {
  const { data: emails, error, isLoading, mutate } = useSWR<EmailSummary[]>(
    "/api/emails?limit=25",
    fetcher,
    {
      refreshInterval: 1000 * 60,
    },
  );
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [draftState, setDraftState] = useState<{
    draft: string;
    analysis?: DraftResponse["analysis"];
  } | null>(null);
  const [isGenerating, setGenerating] = useState(false);
  const [sendingState, setSendingState] = useState<"idle" | "draft" | "send">("idle");
  const [agentLog, setAgentLog] = useState<string[]>([]);
  const [agentRunning, setAgentRunning] = useState(false);

  const selectedEmail = useMemo(() => {
    if (!emails || !selectedEmailId) return null;
    return emails.find((email) => email.id === selectedEmailId) ?? null;
  }, [emails, selectedEmailId]);

  const handleSelectEmail = useCallback(
    (email: EmailSummary) => {
      setSelectedEmailId(email.id);
      setDraftState(null);
    },
    [setSelectedEmailId],
  );

  const triggerDraft = useCallback(async () => {
    if (!selectedEmail) return;
    setGenerating(true);
    try {
      const response = await fetch(`/api/emails/${selectedEmail.id}/draft`, {
        method: "POST",
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error ?? "Failed to generate draft");
      }
      const data = (await response.json()) as DraftResponse;
      setDraftState(data);
    } catch (err) {
      setAgentLog((prev) => [
        `[draft:error] ${selectedEmail.subject} -> ${(err as Error).message}`,
        ...prev,
      ]);
    } finally {
      setGenerating(false);
    }
  }, [selectedEmail]);

  const sendDraft = useCallback(
    async (mode: "send" | "draft") => {
      if (!selectedEmail || !draftState?.draft) return;
      setSendingState(mode);
      try {
        const response = await fetch(`/api/emails/${selectedEmail.id}/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            body: draftState.draft,
            mode,
          }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error ?? "Failed to send email");
        }
        setAgentLog((prev) => [
          `[${mode}] ${selectedEmail.subject} -> Success`,
          ...prev,
        ]);
        await mutate();
        setDraftState(null);
      } catch (err) {
        setAgentLog((prev) => [
          `[${mode}:error] ${selectedEmail.subject} -> ${(err as Error).message}`,
          ...prev,
        ]);
      } finally {
        setSendingState("idle");
      }
    },
    [selectedEmail, draftState, mutate],
  );

  const runAgent = useCallback(
    async (mode: "send" | "draft") => {
      setAgentRunning(true);
      try {
        const response = await fetch("/api/agent/run", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            autoSend: mode === "send",
          }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error ?? "Agent run failed");
        }
        const data = await response.json();
        setAgentLog((prev) => [
          `[agent:${mode}] processed=${data.processed.length} errors=${data.errors.length}`,
          ...prev,
        ]);
        await mutate();
      } catch (err) {
        setAgentLog((prev) => [
          `[agent:${mode}:error] ${(err as Error).message}`,
          ...prev,
        ]);
      } finally {
        setAgentRunning(false);
      }
    },
    [mutate],
  );

  return (
    <div className="flex h-[calc(100vh-4rem)] gap-6">
      <aside className="flex w-80 flex-col rounded-2xl border border-zinc-200 bg-white/80 shadow-sm backdrop-blur">
        <div className="border-b border-zinc-100 px-4 py-4">
          <h2 className="text-lg font-semibold text-zinc-900">Inbox</h2>
          <p className="text-sm text-zinc-500">Monitored threads</p>
        </div>
        <div className="flex-1 overflow-y-auto">
          {isLoading && <p className="p-4 text-sm text-zinc-500">Loading emails…</p>}
          {error && (
            <p className="p-4 text-sm text-rose-500">
              Failed to load emails: {error.message}
            </p>
          )}
          <ul className="divide-y divide-zinc-100">
            {emails?.map((email) => (
              <li key={email.id}>
                <button
                  onClick={() => handleSelectEmail(email)}
                  className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition ${
                    selectedEmailId === email.id ? "bg-zinc-100" : "hover:bg-zinc-50"
                  }`}
                >
                  <span className="line-clamp-1 text-sm font-medium text-zinc-900">
                    {email.subject || "(no subject)"}
                  </span>
                  <span className="line-clamp-1 text-xs text-zinc-500">
                    {formatSender(email.from)}
                  </span>
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>{formatDistanceToNow(new Date(email.internalDate), { addSuffix: true })}</span>
                    <span>{email.labels.join(", ")}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <section className="flex flex-1 flex-col gap-6">
        <header className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white/80 px-6 py-4 shadow-sm">
          <div>
            <h1 className="text-xl font-semibold text-zinc-900">Inbox Copilot</h1>
            <p className="text-sm text-zinc-500">
              Draft, send, and monitor replies automatically.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => runAgent("draft")}
              disabled={agentRunning}
              className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:border-zinc-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {agentRunning ? "Running…" : "Draft All"}
            </button>
            <button
              onClick={() => runAgent("send")}
              disabled={agentRunning}
              className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {agentRunning ? "Running…" : "Auto Reply"}
            </button>
          </div>
        </header>

        <div className="grid flex-1 grid-cols-2 gap-6">
          <div className="flex flex-col rounded-2xl border border-zinc-200 bg-white/80 p-6 shadow-sm">
            {selectedEmail ? (
              <>
                <div className="space-y-2 border-b border-zinc-100 pb-4">
                  <h2 className="text-lg font-semibold text-zinc-900">
                    {selectedEmail.subject || "(no subject)"}
                  </h2>
                  <p className="text-sm text-zinc-600">
                    From: <span className="font-medium">{formatSender(selectedEmail.from)}</span>
                  </p>
                  <p className="text-xs text-zinc-400">
                    Received {formatDistanceToNow(new Date(selectedEmail.internalDate), { addSuffix: true })}
                  </p>
                </div>
                <article className="mt-4 flex-1 overflow-y-auto rounded-xl bg-zinc-50 p-4 text-sm leading-6 text-zinc-700">
                  <pre className="whitespace-pre-wrap font-sans">{selectedEmail.body || selectedEmail.snippet}</pre>
                </article>
                <div className="mt-4">
                  <button
                    onClick={triggerDraft}
                    disabled={isGenerating}
                    className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isGenerating ? "Generating…" : "Generate Reply Draft"}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">
                Select an email to view details
              </div>
            )}
          </div>

          <div className="flex flex-col rounded-2xl border border-zinc-200 bg-white/80 p-6 shadow-sm">
            {draftState && selectedEmail ? (
              <>
                <header className="flex items-center justify-between border-b border-zinc-100 pb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-zinc-900">Draft Reply</h3>
                    <p className="text-xs text-zinc-500">
                      Confidence: {confidenceLabel(draftState.analysis?.confidence)} (
                      {draftState.analysis?.confidence?.toFixed(2) ?? "—"})
                    </p>
                  </div>
                  {draftState.analysis?.tone && (
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${toneBadgeStyles[draftState.analysis.tone] ?? "bg-zinc-100 text-zinc-600"}`}
                    >
                      Tone: {draftState.analysis.tone}
                    </span>
                  )}
                </header>

                <textarea
                  className="mt-4 flex-1 rounded-xl border border-zinc-200 bg-white p-4 text-sm leading-6 text-zinc-800 shadow-inner focus:outline-none focus:ring-2 focus:ring-zinc-300"
                  value={draftState.draft}
                  onChange={(event) =>
                    setDraftState((prev) =>
                      prev ? { ...prev, draft: event.target.value } : prev,
                    )
                  }
                />

                <footer className="mt-4 flex items-center justify-between">
                  <div className="text-xs text-zinc-500">
                    Summary: {draftState.analysis?.summary ?? "—"}
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => sendDraft("draft")}
                      disabled={sendingState !== "idle"}
                      className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:border-zinc-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sendingState === "draft" ? "Saving…" : "Save Draft"}
                    </button>
                    <button
                      onClick={() => sendDraft("send")}
                      disabled={sendingState !== "idle"}
                      className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sendingState === "send" ? "Sending…" : "Send Now"}
                    </button>
                  </div>
                </footer>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">
                Drafts will appear here after generation.
              </div>
            )}
          </div>
        </div>

        <section className="rounded-2xl border border-zinc-200 bg-white/80 p-6 shadow-sm">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Activity Log
          </h3>
          <ul className="mt-3 space-y-2 text-sm">
            {agentLog.length === 0 && (
              <li className="text-zinc-400">No activity yet. Actions will show up here.</li>
            )}
            {agentLog.map((entry, index) => (
              <li key={index} className="rounded-lg bg-zinc-50 px-3 py-2 text-zinc-600">
                {entry}
              </li>
            ))}
          </ul>
        </section>
      </section>
    </div>
  );
}

