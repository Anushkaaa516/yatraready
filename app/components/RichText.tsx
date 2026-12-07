// app/components/RichText.tsx
// Turns the assistant's simple Markdown into tidy HTML: **bold**, *italic*, `code`,
// links, headings, and numbered or bulleted lists. It builds React elements directly
// (no raw HTML), so nothing in an answer can inject markup into the page.
import { Fragment, ReactNode } from "react";
import styles from "./ChatWidget.module.css";

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; text: string }
  | { kind: "ol" | "ul"; items: string[]; start: number };

const OL = /^\s*(\d+)[.)]\s+(.*)$/;
const UL = /^\s*[-*•]\s+(.*)$/;
const H = /^\s*#{1,6}\s+(.*)$/;

function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let cur: Block | null = null;
  const push = () => {
    if (cur) blocks.push(cur);
    cur = null;
  };

  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!line.trim()) {
      push();
    } else if ((m = line.match(H))) {
      push();
      blocks.push({ kind: "h", text: m[1] });
    } else if ((m = line.match(OL))) {
      if (cur?.kind !== "ol") {
        push();
        cur = { kind: "ol", items: [], start: Number(m[1]) || 1 };
      }
      cur.items.push(m[2]);
    } else if ((m = line.match(UL))) {
      if (cur?.kind !== "ul") {
        push();
        cur = { kind: "ul", items: [], start: 1 };
      }
      cur.items.push(m[1]);
    } else if (cur && (cur.kind === "ol" || cur.kind === "ul") && /^\s{2,}/.test(raw)) {
      // indented continuation of the previous list item
      cur.items[cur.items.length - 1] += " " + line.trim();
    } else {
      if (cur?.kind !== "p") {
        push();
        cur = { kind: "p", lines: [] };
      }
      cur.lines.push(line);
    }
  }
  push();
  return blocks;
}

// **bold**, __bold__, *italic*, _italic_, `code`, [text](https://…), bare https:// links
const INLINE =
  /(\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\s][^*]*)\*|(?<![\w])_([^_\s][^_]*)_(?![\w])|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+[^\s<.,;:!?)\]]))/g;

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const k = `${keyBase}-${i++}`;
    if (m[2] ?? m[3]) out.push(<strong key={k}>{inline(m[2] ?? m[3], k)}</strong>);
    else if (m[4] ?? m[5]) out.push(<em key={k}>{inline(m[4] ?? m[5], k)}</em>);
    else if (m[6]) out.push(<code key={k} className={styles.code}>{m[6]}</code>);
    else if (m[7] && m[8])
      out.push(<a key={k} href={m[8]} target="_blank" rel="noopener noreferrer">{m[7]}</a>);
    else if (m[9])
      out.push(<a key={k} href={m[9]} target="_blank" rel="noopener noreferrer">{m[9]}</a>);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function RichText({ text }: { text: string }) {
  return (
    <div className={styles.rich}>
      {toBlocks(text).map((b, bi) => {
        const k = `b${bi}`;
        if (b.kind === "h") return <p key={k} className={styles.heading}>{inline(b.text, k)}</p>;
        if (b.kind === "p")
          return (
            <p key={k}>
              {b.lines.map((l, li) => (
                <Fragment key={li}>
                  {li > 0 && <br />}
                  {inline(l, `${k}-${li}`)}
                </Fragment>
              ))}
            </p>
          );
        const items = b.items.map((it, ii) => <li key={ii}>{inline(it, `${k}-${ii}`)}</li>);
        return b.kind === "ol" ? (
          <ol key={k} start={b.start}>{items}</ol>
        ) : (
          <ul key={k}>{items}</ul>
        );
      })}
    </div>
  );
}
