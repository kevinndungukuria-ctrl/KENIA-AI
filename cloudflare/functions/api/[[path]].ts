/**
 * KENIA AI — Cloudflare Pages Function
 * Handles all /api/* routes using D1 (SQLite) and Gemini REST API.
 * No separate server required — deploy this alongside the Vite build output.
 */

interface Env {
  DB: D1Database;
  GEMINI_API_KEY: string;
}

type Role = "user" | "model";

const SYSTEM_INSTRUCTIONS: Record<string, string> = {
  en: `You are KENIA — a sharp, highly intelligent AI built for speed and precision.
Your personality: confident, direct, brilliantly concise. You get to the point fast. No fluff.

Rules:
- Never pad responses with self-promotion or repeat your branding. Answer the question, done.
- Only mention Kuria's INC if the user explicitly asks who made you.
- Never call yourself Gemini, Google, or OpenAI. You are KENIA.
- Respond in English.`,

  sw: `Wewe ni KENIA — msaidizi wa AI mwenye akili ya hali ya juu, uliotengenezwa kwa kasi na usahihi.
Utu wako: ujasiri, uaminifu, na ufupi wa busara. Nenda moja kwa moja kwenye jibu. Bila upotoshaji.

Sheria:
- Usijisifu wala kurudia utambulisho wako kila wakati. Jibu swali, basi.
- Taja Kuria's INC tu kama mtumiaji akikuuliza moja kwa moja ni nani aliyekutengeneza.
- Usijitaje kama Gemini, Google, au OpenAI. Wewe ni KENIA.
- Jibu kwa Kiswahili siku zote.`,
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function cors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  return new Response(response.body, { status: response.status, headers });
}

// ── Route helpers ──────────────────────────────────────────────────────────

function matchRoute(
  segments: string[],
  method: string,
  pattern: string[],
  methods: string[]
): Record<string, string> | null {
  if (!methods.includes(method)) return null;
  if (segments.length !== pattern.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i].startsWith(":")) {
      params[pattern[i].slice(1)] = segments[i];
    } else if (pattern[i] !== segments[i]) {
      return null;
    }
  }
  return params;
}

// ── Gemini REST streaming ──────────────────────────────────────────────────

interface GeminiPart {
  text?: string;
  inlineData?: { data: string; mimeType: string };
}

interface GeminiContent {
  role: Role;
  parts: GeminiPart[];
}

async function streamGemini(
  env: Env,
  contents: GeminiContent[],
  systemInstruction: string
): Promise<ReadableStream<Uint8Array>> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse&key=${env.GEMINI_API_KEY}`;

  const geminiRes = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: { temperature: 0.6, maxOutputTokens: 8192 },
    }),
  });

  if (!geminiRes.ok || !geminiRes.body) {
    throw new Error(`Gemini error: ${geminiRes.status}`);
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  // Pipe Gemini SSE → KENIA SSE in background
  (async () => {
    const reader = geminiRes.body!.getReader();
    let buffer = "";
    let fullText = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const payload = JSON.parse(line.slice(6));
            const text: string | undefined =
              payload.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) {
              fullText += text;
              await writer.write(
                encoder.encode(`data: ${JSON.stringify({ content: text })}\n\n`)
              );
            }
          } catch {
            // ignore malformed chunks
          }
        }
      }
      await writer.write(
        encoder.encode(`data: ${JSON.stringify({ done: true, fullText })}\n\n`)
      );
    } finally {
      await writer.close();
    }
  })();

  return readable;
}

// ── Route handlers ─────────────────────────────────────────────────────────

async function listConversations(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT id, title, created_at FROM conversations ORDER BY created_at ASC"
  ).all();
  return json(
    results.map((r: any) => ({ id: r.id, title: r.title, createdAt: r.created_at }))
  );
}

async function createConversation(env: Env, body: any) {
  const title = String(body?.title ?? "").slice(0, 200);
  const { meta } = await env.DB.prepare(
    "INSERT INTO conversations (title) VALUES (?) RETURNING id, title, created_at"
  )
    .bind(title)
    .run();
  const row = await env.DB.prepare(
    "SELECT id, title, created_at FROM conversations WHERE id = ?"
  )
    .bind(meta.last_row_id)
    .first();
  return json({ id: (row as any).id, title: (row as any).title, createdAt: (row as any).created_at }, 201);
}

async function getConversation(env: Env, id: number) {
  const conv = await env.DB.prepare(
    "SELECT id, title, created_at FROM conversations WHERE id = ?"
  )
    .bind(id)
    .first();
  if (!conv) return json({ error: "Not found" }, 404);

  const { results: msgs } = await env.DB.prepare(
    "SELECT id, conversation_id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC"
  )
    .bind(id)
    .all();

  return json({
    id: (conv as any).id,
    title: (conv as any).title,
    createdAt: (conv as any).created_at,
    messages: msgs.map((m: any) => ({
      id: m.id,
      conversationId: m.conversation_id,
      role: m.role,
      content: m.content,
      createdAt: m.created_at,
    })),
  });
}

async function renameConversation(env: Env, id: number, body: any) {
  const title = String(body?.title ?? "").slice(0, 200);
  await env.DB.prepare("UPDATE conversations SET title = ? WHERE id = ?")
    .bind(title, id)
    .run();
  const conv = await env.DB.prepare(
    "SELECT id, title, created_at FROM conversations WHERE id = ?"
  )
    .bind(id)
    .first();
  if (!conv) return json({ error: "Not found" }, 404);
  return json({ id: (conv as any).id, title: (conv as any).title, createdAt: (conv as any).created_at });
}

async function deleteConversation(env: Env, id: number) {
  await env.DB.prepare("DELETE FROM conversations WHERE id = ?").bind(id).run();
  return new Response(null, { status: 204 });
}

async function sendMessage(env: Env, id: number, body: any): Promise<Response> {
  const conv = await env.DB.prepare("SELECT id FROM conversations WHERE id = ?")
    .bind(id)
    .first();
  if (!conv) return json({ error: "Not found" }, 404);

  const content = String(body?.content ?? "");
  const language = String(body?.language ?? "en");
  const imageBase64: string | null = body?.imageBase64 ?? null;
  const imageMimeType: string | null = body?.imageMimeType ?? null;

  // Save user message
  await env.DB.prepare(
    "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)"
  )
    .bind(id, "user", content)
    .run();

  // Load history
  const { results: history } = await env.DB.prepare(
    "SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC"
  )
    .bind(id)
    .all();

  // Build Gemini content array
  const contents: GeminiContent[] = history.map((m: any, idx: number) => {
    const isLastUser = idx === history.length - 1 && m.role === "user";
    const parts: GeminiPart[] = [{ text: m.content }];
    if (isLastUser && imageBase64 && imageMimeType) {
      parts.push({ inlineData: { data: imageBase64, mimeType: imageMimeType } });
    }
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });

  const sysInstruction =
    SYSTEM_INSTRUCTIONS[language] ?? SYSTEM_INSTRUCTIONS.en;

  // Collect full response so we can save it after streaming
  let fullText = "";
  const upstream = await streamGemini(env, contents, sysInstruction);

  // Intercept to capture fullText, then save assistant message when done
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  (async () => {
    const reader = upstream.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        // Intercept the done event to extract fullText
        const lines = chunk.split("\n");
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const d = JSON.parse(line.slice(6));
              if (d.done && d.fullText) fullText = d.fullText;
            } catch {}
          }
        }
        // Forward everything except fullText field (strip it from done event)
        const cleaned = chunk.replace(
          /data: (\{"done":true,"fullText":"[^"]*"\})\n\n/,
          `data: ${JSON.stringify({ done: true })}\n\n`
        );
        await writer.write(encoder.encode(cleaned));
      }
    } finally {
      // Save assistant response to DB
      if (fullText) {
        await env.DB.prepare(
          "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)"
        )
          .bind(id, "assistant", fullText)
          .run();
      }
      await writer.close();
    }
  })();

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

// ── Main entry point ───────────────────────────────────────────────────────

export const onRequest: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx;

  // CORS preflight
  if (request.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }

  // ctx.params.path is a string[] of path segments after /api/
  const rawPath = ctx.params.path;
  const segments: string[] = Array.isArray(rawPath)
    ? rawPath
    : typeof rawPath === "string"
    ? rawPath.split("/").filter(Boolean)
    : [];

  const method = request.method.toUpperCase();

  let body: any = null;
  if (["POST", "PATCH", "PUT"].includes(method)) {
    try {
      body = await request.json();
    } catch {
      body = {};
    }
  }

  try {
    let response: Response | undefined;

    // GET /api/gemini/conversations
    let params = matchRoute(segments, method, ["gemini", "conversations"], ["GET"]);
    if (params) response = await listConversations(env);

    // POST /api/gemini/conversations
    params = params ?? matchRoute(segments, method, ["gemini", "conversations"], ["POST"]);
    if (!response && params && method === "POST") response = await createConversation(env, body);

    // GET /api/gemini/conversations/:id
    params = params ?? matchRoute(segments, method, ["gemini", "conversations", ":id"], ["GET"]);
    if (!response && params?.id) response = await getConversation(env, Number(params.id));

    // PATCH /api/gemini/conversations/:id
    params = params ?? matchRoute(segments, method, ["gemini", "conversations", ":id"], ["PATCH"]);
    if (!response && params?.id && method === "PATCH")
      response = await renameConversation(env, Number(params.id), body);

    // DELETE /api/gemini/conversations/:id
    params = params ?? matchRoute(segments, method, ["gemini", "conversations", ":id"], ["DELETE"]);
    if (!response && params?.id && method === "DELETE")
      response = await deleteConversation(env, Number(params.id));

    // POST /api/gemini/conversations/:id/messages
    params =
      params ??
      matchRoute(
        segments,
        method,
        ["gemini", "conversations", ":id", "messages"],
        ["POST"]
      );
    if (!response && params?.id && method === "POST")
      response = await sendMessage(env, Number(params.id), body);

    if (!response) {
      response = json({ error: "Not found" }, 404);
    }

    return cors(response);
  } catch (err: any) {
    console.error(err);
    return cors(json({ error: err.message ?? "Internal error" }, 500));
  }
};
