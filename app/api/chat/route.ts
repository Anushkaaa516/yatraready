// app/api/chat/route.ts
// Server-side only: relays chat messages to the Pinecone Assistant "yatraready".
// The API key is read from the PINECONE_API_KEY environment variable on Vercel
// and never reaches the visitor's browser.
import { Pinecone } from "@pinecone-database/pinecone";

export const maxDuration = 60; // seconds; long answers can take a while

const ASSISTANT_NAME = process.env.PINECONE_ASSISTANT ?? "yatraready";
const MAX_TURNS = 20; // conversation history sent to Pinecone
const MAX_CHARS = 2000; // longest single visitor message
const RATE_LIMIT = 20; // messages per visitor per 10 minutes (best effort)

type Turn = { role: "user" | "assistant"; content: string };

let pc: Pinecone | null = null;
function client() {
  if (!process.env.PINECONE_API_KEY) throw new Error("PINECONE_API_KEY is not set");
  pc ??= new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
  return pc;
}

// Simple per-IP limiter. Each Vercel instance keeps its own counts, so this
// slows down abuse rather than stopping it outright.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT;
}

function isTurn(x: unknown): x is Turn {
  const t = x as Turn;
  return (
    !!t &&
    (t.role === "user" || t.role === "assistant") &&
    typeof t.content === "string" &&
    t.content.trim().length > 0 &&
    t.content.length <= MAX_CHARS * 4
  );
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (limited(ip)) {
    return new Response("You're sending messages very quickly. Please wait a few minutes.", { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const all = (body as { messages?: unknown })?.messages;
  if (!Array.isArray(all) || all.length === 0 || !all.every(isTurn)) {
    return new Response("Bad request", { status: 400 });
  }
  const messages = (all as Turn[]).slice(-MAX_TURNS);
  const last = messages[messages.length - 1];
  if (last.role !== "user" || last.content.length > MAX_CHARS) {
    return new Response("Bad request", { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const assistant = client().assistant({ name: ASSISTANT_NAME });
        const chunks = await assistant.chatStream({ messages });
        for await (const chunk of chunks) {
          if (chunk.type === "content_chunk" && chunk.delta?.content) {
            controller.enqueue(encoder.encode(chunk.delta.content));
          }
        }
      } catch (err) {
        console.error("Pinecone chat error:", err);
        controller.enqueue(
          encoder.encode("\n\nSorry, I couldn't reach the assistant right now. Please try again in a moment.")
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

// GET /api/chat: a quick health check. Says whether the key is set and whether the
// assistant can be found, without revealing the key itself.
export async function GET() {
  const keySet = Boolean(process.env.PINECONE_API_KEY);
  if (!keySet) return Response.json({ keySet, assistant: ASSISTANT_NAME, ok: false, problem: "PINECONE_API_KEY is not set for this deployment" });
  try {
    const a = await client().describeAssistant(ASSISTANT_NAME);
    return Response.json({ keySet, assistant: ASSISTANT_NAME, ok: a.status === "Ready", status: a.status });
  } catch (err) {
    const e = err as { name?: string; message?: string };
    return Response.json({ keySet, assistant: ASSISTANT_NAME, ok: false, problem: `${e.name ?? "Error"}: ${(e.message ?? "").slice(0, 200)}` });
  }
}
