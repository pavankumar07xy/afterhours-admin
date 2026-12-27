"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

type Message = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export default function ProjectChat({
  projectId,
  clientId,
  clientName,
  projectTitle,
}: {
  projectId: string;
  clientId: string | null;
  clientName: string;
  projectTitle: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [userId, setUserId] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [markingRead, setMarkingRead] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    try {
    const { data: auth, error: authError } =
      await supabase.auth.getUser();

    if (currentRequest !== requestId.current) return;
    if (authError || !auth.user) {
      setUserId("");
      setMessages([]);
      setUnread(0);
      throw new Error(authError?.message || "Sign in to view project chat.");
    }

    const uid = auth.user.id;
    setUserId(uid);

    const [messagesResult, readResult] = await Promise.all([
      supabase
        .from("project_messages")
        .select("id,sender_id,body,created_at")
        .eq("project_id", projectId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("project_chat_reads")
        .select("last_read_at")
        .eq("project_id", projectId)
        .eq("user_id", uid)
        .maybeSingle(),
    ]);

    if (currentRequest !== requestId.current) return;
    if (messagesResult.error || readResult.error) {
      setError(
        messagesResult.error?.message ||
        readResult.error?.message ||
        "Unable to load chat."
      );
      return;
    }

    const items = messagesResult.data ?? [];
    setMessages([...items].reverse());

    let countQuery = supabase
      .from("project_messages")
      .select("id", { count: "exact", head: true })
      .eq("project_id", projectId)
      .neq("sender_id", uid);

    if (readResult.data) {
      countQuery = countQuery.gt(
        "created_at",
        readResult.data.last_read_at
      );
    }

    const { count, error: countError } = await countQuery;
    if (currentRequest !== requestId.current) return;
    if (countError) throw countError;
    setUnread(count ?? 0);
    setError("");
    } catch (cause) {
      if (currentRequest === requestId.current) {
        setError(cause instanceof Error ? cause.message : "Unable to load chat.");
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    // Initial remote fetch; subsequent refreshes come from subscription events.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();

    const channel = supabase
      .channel(`admin-chat-${projectId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "project_messages",
          filter: `project_id=eq.${projectId}`,
        },
        () => void load()
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void load();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setError("Live updates disconnected. Refresh chat to check for new messages.");
        }
      });

    return () => {
      requestId.current += 1;
      void supabase.removeChannel(channel);
    };
  }, [projectId, load]);

  async function markRead() {
    if (!userId || markingRead) return;
    setMarkingRead(true);
    setError("");

    try {
    const { error } = await supabase
      .from("project_chat_reads")
      .upsert(
        {
          project_id: projectId,
          user_id: userId,
          last_read_at: new Date().toISOString(),
        },
        { onConflict: "project_id,user_id" }
      );

    if (error) {
      setError(error.message);
      return;
    }

    await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to mark chat as read.");
    } finally {
      setMarkingRead(false);
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !userId || sending) return;

    setSending(true);
    setError("");

    try {
    const { error } = await supabase
      .from("project_messages")
      .insert({
        project_id: projectId,
        sender_id: userId,
        body: draft.trim(),
      });

    if (error) {
      setError(error.message);
      return;
    }

    setDraft("");
    await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mt-5 rounded-xl border border-[#333] bg-[#111] p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h4 className="break-words font-bold">Chat · {clientName}</h4>
          <p className="mt-1 text-xs text-[#aaa]">
            {projectTitle} · Private conversation
          </p>
        </div>

        {unread > 0 && (
          <span className="rounded-full bg-[#ff0033] px-3 py-1 text-xs font-bold">
            {unread} unread
          </span>
        )}
      </div>

      <div aria-label="Project messages" aria-busy={loading} className="max-h-96 space-y-3 overflow-y-auto rounded-xl bg-[#080808] p-4">
        {loading && <p className="text-sm text-[#888]">Loading conversation...</p>}
        {messages.map((message) => {
          const mine = message.sender_id === userId;

          return (
            <div
              key={message.id}
              className={`flex ${
                mine ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[85%] rounded-2xl p-3 ${
                  mine ? "bg-[#c90030]" : "bg-[#292929]"
                }`}
              >
                <p className="whitespace-pre-wrap break-words text-sm">
                  {message.body}
                </p>

                <p className="mt-2 text-[10px] text-[#ddd]">
                  {mine ? "You" : message.sender_id === clientId ? clientName : "Team member"} ·{" "}
                  {new Date(
                    message.created_at
                  ).toLocaleTimeString()}
                </p>
              </div>
            </div>
          );
        })}

        {!loading && !error && messages.length === 0 && (
          <p className="text-center text-sm text-[#888]">
            No messages yet.
          </p>
        )}
      </div>

      <div className="mt-3 flex justify-end">
        <button type="button" className="secondary-button mr-2 text-xs" onClick={() => void load()}>
          REFRESH CHAT
        </button>
        <button
          type="button"
          disabled={!userId || loading || markingRead}
          className="secondary-button text-xs"
          onClick={() => void markRead()}
        >
          {markingRead ? "MARKING..." : "MARK AS READ"}
        </button>
      </div>

      <form onSubmit={send} className="mt-4 flex gap-2">
        <input
          aria-label="Message to project participants"
          disabled={sending || !userId}
          className="field min-w-0 flex-1"
          placeholder="Write a reply..."
          value={draft}
          maxLength={2000}
          onChange={(e) => setDraft(e.target.value)}
        />

        <button
          className="primary-button"
          disabled={sending || !userId || !draft.trim()}
        >
          {sending ? "SENDING..." : "SEND"}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-xs text-[#ff8198]">
          {error}
        </p>
      )}
    </div>
  );
}
