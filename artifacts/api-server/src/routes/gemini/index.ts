import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, conversations, messages } from "@workspace/db";
import { ai } from "@workspace/integrations-gemini-ai";
import {
  CreateGeminiConversationBody,
  GetGeminiConversationParams,
  DeleteGeminiConversationParams,
  ListGeminiMessagesParams,
  SendGeminiMessageParams,
  SendGeminiMessageBody,
  RenameGeminiConversationParams,
  RenameGeminiConversationBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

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

// GET /gemini/conversations
router.get("/gemini/conversations", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(conversations)
    .orderBy(conversations.createdAt);
  res.json(rows.map((c) => ({
    id: c.id,
    title: c.title,
    createdAt: c.createdAt.toISOString(),
  })));
});

// POST /gemini/conversations
router.post("/gemini/conversations", async (req, res): Promise<void> => {
  const parsed = CreateGeminiConversationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [row] = await db
    .insert(conversations)
    .values({ title: parsed.data.title })
    .returning();
  res.status(201).json({
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
  });
});

// PATCH /gemini/conversations/:id  (rename)
router.patch("/gemini/conversations/:id", async (req, res): Promise<void> => {
  const params = RenameGeminiConversationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = RenameGeminiConversationBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const [updated] = await db
    .update(conversations)
    .set({ title: body.data.title })
    .where(eq(conversations.id, params.data.id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  res.json({
    id: updated.id,
    title: updated.title,
    createdAt: updated.createdAt.toISOString(),
  });
});

// GET /gemini/conversations/:id
router.get("/gemini/conversations/:id", async (req, res): Promise<void> => {
  const params = GetGeminiConversationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, params.data.id));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conv.id))
    .orderBy(messages.createdAt);
  res.json({
    id: conv.id,
    title: conv.title,
    createdAt: conv.createdAt.toISOString(),
    messages: msgs.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      role: m.role,
      content: m.content,
      createdAt: m.createdAt.toISOString(),
    })),
  });
});

// DELETE /gemini/conversations/:id
router.delete("/gemini/conversations/:id", async (req, res): Promise<void> => {
  const params = DeleteGeminiConversationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [deleted] = await db
    .delete(conversations)
    .where(eq(conversations.id, params.data.id))
    .returning();
  if (!deleted) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  res.sendStatus(204);
});

// GET /gemini/conversations/:id/messages
router.get("/gemini/conversations/:id/messages", async (req, res): Promise<void> => {
  const params = ListGeminiMessagesParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, params.data.id))
    .orderBy(messages.createdAt);
  res.json(msgs.map((m) => ({
    id: m.id,
    conversationId: m.conversationId,
    role: m.role,
    content: m.content,
    createdAt: m.createdAt.toISOString(),
  })));
});

// POST /gemini/conversations/:id/messages  (SSE streaming)
router.post("/gemini/conversations/:id/messages", async (req, res): Promise<void> => {
  const params = SendGeminiMessageParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = SendGeminiMessageBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const convId = params.data.id;
  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, convId));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  // Save user message (store text content for history)
  await db.insert(messages).values({
    conversationId: convId,
    role: "user",
    content: body.data.content,
  });

  // Load full history for context (text only)
  const history = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, convId))
    .orderBy(messages.createdAt);

  // Build chat messages — inject image on the last user turn if provided
  const chatMessages = history.map((m, idx) => {
    const isLastUser = idx === history.length - 1 && m.role === "user";
    const parts: object[] = [{ text: m.content }];

    if (isLastUser && body.data.imageBase64 && body.data.imageMimeType) {
      parts.push({
        inlineData: {
          data: body.data.imageBase64,
          mimeType: body.data.imageMimeType,
        },
      });
    }

    return {
      role: m.role === "assistant" ? "model" : "user" as "model" | "user",
      parts,
    };
  });

  const lang = body.data.language && SYSTEM_INSTRUCTIONS[body.data.language]
    ? body.data.language
    : "en";

  // Set up SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let fullResponse = "";

  const stream = await ai.models.generateContentStream({
    model: "gemini-2.5-flash",
    contents: chatMessages,
    config: {
      systemInstruction: SYSTEM_INSTRUCTIONS[lang],
      temperature: 0.6,
      maxOutputTokens: 8192,
    },
  });

  for await (const chunk of stream) {
    const text = chunk.text;
    if (text) {
      fullResponse += text;
      res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
    }
  }

  // Save assistant response
  await db.insert(messages).values({
    conversationId: convId,
    role: "assistant",
    content: fullResponse,
  });

  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

export default router;
