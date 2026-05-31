import React, { useState, useRef, useEffect } from "react";
import {
  useGetGeminiConversation,
  useCreateGeminiConversation,
  getListGeminiConversationsQueryKey,
  getGetGeminiConversationQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Send, Zap, Paperclip, X, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface ChatAreaProps {
  conversationId: number | null;
  onConversationCreated: (id: number) => void;
  language: string;
}

const UI_TEXT: Record<string, Record<string, string>> = {
  en: {
    welcome: "Welcome to KENIA",
    subtitle: "Powered by Kuria's INC. Your next-gen intelligence cockpit is ready.",
    placeholder: "Start a new conversation...",
    inputPlaceholder: "Type your message...",
    you: "You",
    attach: "Attach image",
    imageAttached: "Image attached",
  },
  sw: {
    welcome: "Karibu KENIA",
    subtitle: "Inayoendeshwa na Kuria's INC. Kituo chako cha akili ya kizazi kipya kiko tayari.",
    placeholder: "Anza mazungumzo mapya...",
    inputPlaceholder: "Andika ujumbe wako...",
    you: "Wewe",
    attach: "Ambatisha picha",
    imageAttached: "Picha imeambatishwa",
  },
};

interface AttachedImage {
  base64: string;
  mimeType: string;
  previewUrl: string;
  name: string;
}

export default function ChatArea({ conversationId, onConversationCreated, language }: ChatAreaProps) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedContent, setStreamedContent] = useState("");
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const t = UI_TEXT[language] ?? UI_TEXT.en;

  const { data: conversation, isLoading } = useGetGeminiConversation(conversationId || 0, {
    query: {
      enabled: !!conversationId,
      queryKey: getGetGeminiConversationQueryKey(conversationId || 0),
    },
  });

  const createConversation = useCreateGeminiConversation();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversation?.messages, streamedContent, isStreaming]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      // dataUrl = "data:<mimeType>;base64,<data>"
      const [meta, base64] = dataUrl.split(",");
      const mimeType = meta.split(":")[1].split(";")[0];
      setAttachedImage({ base64, mimeType, previewUrl: dataUrl, name: file.name });
    };
    reader.readAsDataURL(file);
    // reset so same file can be re-selected
    e.target.value = "";
  };

  const handleSend = async () => {
    if ((!input.trim() && !attachedImage) || isStreaming) return;

    const userMessage = input.trim() || (language === "sw" ? "(picha iliyotumwa)" : "(image sent)");
    const imageToSend = attachedImage;
    setInput("");
    setAttachedImage(null);

    let targetConversationId = conversationId;

    if (!targetConversationId) {
      const title = userMessage.slice(0, 50) + (userMessage.length > 50 ? "..." : "");
      try {
        const newConv = await createConversation.mutateAsync({ data: { title } });
        targetConversationId = newConv.id;
        onConversationCreated(newConv.id);
        queryClient.invalidateQueries({ queryKey: getListGeminiConversationsQueryKey() });
      } catch {
        return;
      }
    }

    if (targetConversationId) {
      // Optimistic user message (show image preview if attached)
      const optimisticContent = imageToSend
        ? `${userMessage}\n\n![image](${imageToSend.previewUrl})`
        : userMessage;

      queryClient.setQueryData(getGetGeminiConversationQueryKey(targetConversationId), (old: any) => {
        if (!old) return old;
        return {
          ...old,
          messages: [
            ...old.messages,
            {
              id: Date.now(),
              conversationId: targetConversationId,
              role: "user",
              content: optimisticContent,
              createdAt: new Date().toISOString(),
            },
          ],
        };
      });

      setIsStreaming(true);
      setStreamedContent("");

      try {
        const BASE = import.meta.env.BASE_URL;
        const response = await fetch(
          `${BASE}api/gemini/conversations/${targetConversationId}/messages`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              content: userMessage,
              language,
              imageBase64: imageToSend?.base64 ?? null,
              imageMimeType: imageToSend?.mimeType ?? null,
            }),
          }
        );

        if (!response.body) throw new Error("No response body");

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            if (line.startsWith("data: ")) {
              try {
                const data = JSON.parse(line.slice(6));
                if (data.done) break;
                if (data.content) setStreamedContent((prev) => prev + data.content);
              } catch {
                // ignore partial parse errors
              }
            }
          }
        }
      } catch {
        // streaming error handled gracefully
      } finally {
        setIsStreaming(false);
        queryClient.invalidateQueries({ queryKey: getGetGeminiConversationQueryKey(targetConversationId) });
        queryClient.invalidateQueries({ queryKey: getListGeminiConversationsQueryKey() });
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const renderMessageContent = (msg: { role: string; content: string }) => {
    // If content has an embedded data URL image (optimistic), render it
    const imageMatch = msg.content.match(/!\[image\]\((data:[^)]+)\)/);
    const textContent = msg.content.replace(/\n\n!\[image\]\(data:[^)]+\)/, "").trim();

    return (
      <>
        {imageMatch && (
          <img
            src={imageMatch[1]}
            alt="Attached"
            className="mb-2 max-h-48 rounded-lg object-contain border border-border/30"
          />
        )}
        {msg.role === "user" ? (
          <div className="whitespace-pre-wrap">{textContent}</div>
        ) : (
          <div className="markdown-content prose dark:prose-invert max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
          </div>
        )}
      </>
    );
  };

  // Welcome / empty state
  if (!conversationId && !isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center h-full p-8 text-center animate-in fade-in zoom-in duration-500">
        <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-6 shadow-[0_0_40px_-10px_rgba(0,200,255,0.3)]">
          <Zap size={40} />
        </div>
        <h2 className="text-3xl font-bold tracking-tight mb-2">{t.welcome}</h2>
        <p className="text-muted-foreground max-w-md mb-10">{t.subtitle}</p>

        {/* Image preview in welcome state */}
        {attachedImage && (
          <div className="mb-4 relative inline-block">
            <img src={attachedImage.previewUrl} alt="preview" className="max-h-32 rounded-lg border border-primary/30" />
            <button
              onClick={() => setAttachedImage(null)}
              className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-0.5"
            >
              <X size={12} />
            </button>
          </div>
        )}

        <div className="w-full max-w-2xl relative">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
          <Button
            size="icon"
            variant="ghost"
            className="absolute left-2 top-2 h-10 w-10 rounded-lg text-muted-foreground hover:text-primary"
            onClick={() => fileInputRef.current?.click()}
            title={t.attach}
          >
            <Paperclip size={18} />
          </Button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t.placeholder}
            className="w-full h-14 pl-14 pr-14 text-lg bg-sidebar/50 border border-border/50 focus:outline-none focus:ring-2 focus:ring-primary rounded-xl text-foreground placeholder:text-muted-foreground"
          />
          <Button
            size="icon"
            className="absolute right-2 top-2 h-10 w-10 rounded-lg"
            onClick={handleSend}
            disabled={!input.trim() && !attachedImage}
          >
            <Send size={18} />
          </Button>
        </div>
        {attachedImage && (
          <p className="mt-2 text-xs text-primary flex items-center gap-1">
            <ImageIcon size={12} /> {t.imageAttached}: {attachedImage.name}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-background relative">
      <div className="flex-1 overflow-y-auto" ref={scrollRef}>
        <div className="max-w-4xl mx-auto p-4 md:p-8 space-y-8 pb-36">
          {conversation?.messages?.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"} animate-in fade-in slide-in-from-bottom-2`}
            >
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                {msg.role === "user" ? t.you : "KENIA"}
              </span>
              <div
                className={`max-w-[85%] rounded-2xl px-5 py-4 ${
                  msg.role === "user"
                    ? "bg-primary/10 text-foreground border border-primary/20 rounded-tr-sm"
                    : "bg-sidebar/50 text-foreground border border-border/50 rounded-tl-sm"
                }`}
              >
                {renderMessageContent(msg)}
              </div>
            </div>
          ))}

          {isStreaming && (
            <div className="flex flex-col items-start animate-in fade-in">
              <span className="text-xs font-medium text-primary uppercase tracking-wider mb-1">KENIA</span>
              <div className="max-w-[85%] rounded-2xl px-5 py-4 bg-sidebar/50 text-foreground border border-primary/30 rounded-tl-sm shadow-[0_0_15px_-5px_rgba(0,200,255,0.2)]">
                <div className="markdown-content prose dark:prose-invert max-w-none">
                  {streamedContent && (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamedContent}</ReactMarkdown>
                  )}
                  <span className="inline-block w-2 h-4 bg-primary ml-1 animate-pulse rounded-sm" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input bar */}
      <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-background via-background/95 to-transparent">
        <div className="max-w-4xl mx-auto">
          {/* Image preview strip */}
          {attachedImage && (
            <div className="mb-2 flex items-center gap-2 px-1">
              <div className="relative inline-block">
                <img src={attachedImage.previewUrl} alt="preview" className="h-14 rounded-lg border border-primary/30 object-cover" />
                <button
                  onClick={() => setAttachedImage(null)}
                  className="absolute -top-1.5 -right-1.5 bg-destructive text-destructive-foreground rounded-full p-0.5"
                >
                  <X size={11} />
                </button>
              </div>
              <span className="text-xs text-primary truncate max-w-xs">{attachedImage.name}</span>
            </div>
          )}

          <div className="relative">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              size="icon"
              variant="ghost"
              className="absolute left-2 top-2 h-10 w-10 rounded-lg text-muted-foreground hover:text-primary"
              onClick={() => fileInputRef.current?.click()}
              disabled={isStreaming}
              title={t.attach}
            >
              <Paperclip size={18} />
            </Button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t.inputPlaceholder}
              disabled={isStreaming}
              className="w-full h-14 pl-14 pr-14 text-lg bg-sidebar border border-border/50 focus:outline-none focus:ring-2 focus:ring-primary rounded-xl text-foreground placeholder:text-muted-foreground disabled:opacity-50"
            />
            <Button
              size="icon"
              className="absolute right-2 top-2 h-10 w-10 rounded-lg"
              onClick={handleSend}
              disabled={(!input.trim() && !attachedImage) || isStreaming}
            >
              <Send size={18} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
