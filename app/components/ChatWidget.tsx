"use client";
// app/components/ChatWidget.tsx
// Floating chat bubble for YatraReady. Add <ChatWidget /> once in app/layout.tsx.
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import styles from "./ChatWidget.module.css";
import RichText from "./RichText";

type Turn = { role: "user" | "assistant"; content: string };

const STORAGE_KEY = "yatraready-chat";
const GREETING =
  "नमस्ते · Namaste! 🙏 I'm the YatraReady assistant. Ask me how YatraReady helps tour operators collect and check pilgrims' documents. You can write in English, हिन्दी, ગુજરાતી or मराठी.";
const SUGGESTIONS = [
  "How does YatraReady work?",
  "Which documents do pilgrims upload?",
  "Do you handle OTPs?",
];

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  // Restore the conversation for this browser tab. The panel starts closed, so the
  // first render matches the server's HTML even when there is saved history.
  const [turns, setTurns] = useState<Turn[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Turn[]) : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(turns.slice(-30)));
    } catch {}
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [turns]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setInput("");
    setBusy(true);

    const history: Turn[] = [...turns, { role: "user", content: question }];
    setTurns([...history, { role: "assistant", content: "" }]);

    let answer = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-20) }),
      });
      if (!res.ok || !res.body) {
        answer = res.status === 429 ? await res.text() : "Sorry, something went wrong. Please try again.";
      } else {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          answer += decoder.decode(value, { stream: true });
          setTurns([...history, { role: "assistant", content: answer }]);
        }
        if (!answer.trim()) answer = "Sorry, I didn't get an answer. Please try again.";
      }
    } catch {
      answer = "Couldn't connect. Please check your internet and try again.";
    }
    setTurns([...history, { role: "assistant", content: answer }]);
    setBusy(false);
    inputRef.current?.focus();
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  }

  return (
    <>
      {open && (
        <div className={styles.panel} role="dialog" aria-label="YatraReady assistant">
          <div className={styles.header}>
            <span className={styles.om} aria-hidden>ॐ</span>
            <div className={styles.titles}>
              <strong>YatraReady Assistant</strong>
              <small>Usually replies in seconds</small>
            </div>
            <button className={styles.iconBtn} onClick={() => setTurns([])} title="Start a new chat" aria-label="Start a new chat">
              ↺
            </button>
            <button className={styles.iconBtn} onClick={() => setOpen(false)} aria-label="Close chat">
              ×
            </button>
          </div>

          <div className={styles.log} ref={logRef} aria-live="polite">
            <div className={`${styles.msg} ${styles.bot}`}>{GREETING}</div>
            {turns.length === 0 && (
              <div className={styles.suggestions}>
                {SUGGESTIONS.map((s) => (
                  <button key={s} className={styles.chip} onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i} className={`${styles.msg} ${t.role === "user" ? styles.user : styles.bot}`}>
                {!t.content ? (
                  <span className={styles.typing}><i /><i /><i /></span>
                ) : t.role === "assistant" ? (
                  <RichText text={t.content} />
                ) : (
                  t.content
                )}
              </div>
            ))}
          </div>

          <form className={styles.form} onSubmit={onSubmit}>
            <textarea
              ref={inputRef}
              className={styles.input}
              rows={1}
              maxLength={2000}
              placeholder="Type your question…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
            />
            <button className={styles.send} type="submit" disabled={busy || !input.trim()}>
              Send
            </button>
          </form>
          <div className={styles.note}>AI answers can be wrong. Never share OTPs in chat.</div>
        </div>
      )}

      <button className={styles.bubble} onClick={() => setOpen((o) => !o)} aria-label={open ? "Close chat" : "Open chat"}>
        {open ? (
          <span className={styles.bubbleX}>×</span>
        ) : (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        )}
      </button>
    </>
  );
}
