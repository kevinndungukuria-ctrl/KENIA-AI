import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  useGetGeminiConversation,
  useCreateGeminiConversation,
  getListGeminiConversationsQueryKey,
  getGetGeminiConversationQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Send, Zap, Paperclip, X, Image as ImageIcon, Mic, MicOff } from "lucide-react";
import { Button } from "@/components/ui/button";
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
    subtitle: "Next-gen intelligence cockpit. Ask anything.",
    placeholder: "Start a new conversation...",
    inputPlaceholder: "Type or speak your message...",
    you: "You",
    attach: "Attach image",
    imageAttached: "Image attached",
    listening: "Listening...",
  },
  sw: {
    welcome: "Karibu KENIA",
    subtitle: "Kituo cha akili ya kizazi kipya. Uliza chochote.",
    placeholder: "Anza mazungumzo mapya...",
    inputPlaceholder: "Andika au sema ujumbe wako...",
    you: "Wewe",
    attach: "Ambatisha picha",
    imageAttached: "Picha imeambatishwa",
    listening: "Inasikia...",
  },
};

interface AttachedImage {
  base64: string;
  mimeType: string;
  previewUrl: string;
  name: string;
}

// Speed badge shown during streaming
function SpeedBadge({ tokensStreamed }: { tokensStreamed: number }) {
  return (
    <div className="flex items-center gap-1 text-[10px] font-mono text-primary/70 px-2 py-0.5 rounded-full border border-primary/20 bg-primary/5">
      <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
      <span>{tokensStreamed} tokens</span>
      <span className="text-muted-foreground">· Flash</span>
    </div>
  );
}

export default function ChatArea({ conversationId, onConversationCreated, language }: ChatAreaProps) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedContent, setStreamedContent] = useState("");
  const [streamedTokens, setStreamedTokens] = useState(0);
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const [isListening, setIsListening] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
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

  // Voice input setup
  const startVoice = useCallback(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.lang = language === "sw" ? "sw-KE" : "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onresult = (e: any) => {
      const transcript = Array.from(e.results)
        .map((r: any) => r[0].transcript)
        .join("");
      setInput(transcript);
    };

    recognition.start();
    recognitionRef.current = recognition;
  }, [language]);

  const stopVoice = useCallback(() => {
    recognitionRef.current?.stop();
    setIsListening(false);
  }, []);

  const toggleVoice = () => {
    if (isListening) stopVoice();
    else startVoice();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      const [meta, base64] = dataUrl.split(",");
      const mimeType = meta.split(":")[1].split(";")[0];
      setAttachedImage({ base64, mimeType, previewUrl: dataUrl, name: file.name });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSend = async () => {
    if ((!input.trim() && !attachedImage) || isStreaming) return;

    const userMessage = input.trim() || (language === "sw" ? "(picha iliyotumwa)" : "(image sent)");
    const imageToSend = attachedImage;
    setInput("");
    setAttachedImage(null);
    if (isListening) stopVoice();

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
      setStreamedTokens(0);
      window.dispatchEvent(new CustomEvent("kenia:warp"));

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
        let tokenCount = 0;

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
                if (data.content) {
                  setStreamedContent((prev) => prev + data.content);
                  tokenCount += data.content.split(/\s+/).length;
                  setStreamedTokens(tokenCount);
                }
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

  // Input bar used in both welcome and chat views
  const InputBar = ({ welcome = false }: { welcome?: boolean }) => (
    <div className={welcome ? "w-full max-w-2xl" : "max-w-4xl mx-auto"}>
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
          <span className="text-xs text-primary flex items-center gap-1 truncate max-w-xs">
            <ImageIcon size={11} /> {attachedImage.name}
          </span>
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
        {/* Attach */}
        <Button
          size="icon"
          variant="ghost"
          className="absolute left-2 top-2 h-10 w-10 rounded-lg text-muted-foreground hover:text-primary"
          onClick={() => fileInputRef.current?.click()}
          disabled={isStreaming}
          title={t.attach}
        >
          <Paperclip size={17} />
        </Button>
        {/* Text input */}
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={isListening ? t.listening : (welcome ? t.placeholder : t.inputPlaceholder)}
          disabled={isStreaming}
          className={`w-full h-14 pl-14 pr-24 text-base bg-sidebar border border-border/50 focus:outline-none focus:ring-2 focus:ring-primary rounded-xl text-foreground placeholder:text-muted-foreground disabled:opacity-50 transition-all ${isListening ? "ring-2 ring-primary border-primary/60" : ""} ${welcome ? "shadow-xl bg-sidebar/50" : "shadow-2xl"}`}
        />
        {/* Mic */}
        <Button
          size="icon"
          variant="ghost"
          className={`absolute right-14 top-2 h-10 w-10 rounded-lg transition-colors ${isListening ? "text-primary animate-pulse" : "text-muted-foreground hover:text-primary"}`}
          onClick={toggleVoice}
          disabled={isStreaming}
          title={isListening ? "Stop" : "Voice input"}
        >
          {isListening ? <MicOff size={17} /> : <Mic size={17} />}
        </Button>
        {/* Send */}
        <Button
          size="icon"
          className="absolute right-2 top-2 h-10 w-10 rounded-lg"
          onClick={handleSend}
          disabled={(!input.trim() && !attachedImage) || isStreaming}
        >
          <Send size={17} />
        </Button>
      </div>
    </div>
  );

  // Welcome state
  if (!conversationId && !isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center h-full p-8 text-center">
        {/* Flash bolt */}
        <div className="relative mb-6">
          <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-[0_0_60px_-10px_rgba(0,200,255,0.5)]">
            <Zap size={40} />
          </div>
          <span className="absolute -top-2 -right-2 text-[9px] font-bold tracking-widest text-primary bg-primary/10 border border-primary/30 rounded-full px-1.5 py-0.5 uppercase">
            Flash
          </span>
        </div>

        <h2 className="text-3xl font-bold tracking-tight mb-2">{t.welcome}</h2>
        <p className="text-muted-foreground max-w-md mb-10 text-sm">{t.subtitle}</p>

        <InputBar welcome />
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
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-medium text-primary uppercase tracking-wider">KENIA</span>
                <SpeedBadge tokensStreamed={streamedTokens} />
              </div>
              <div className="max-w-[85%] rounded-2xl px-5 py-4 bg-sidebar/50 text-foreground border border-primary/30 rounded-tl-sm shadow-[0_0_20px_-8px_rgba(0,200,255,0.3)]">
                <div className="markdown-content prose dark:prose-invert max-w-none">
                  {streamedContent && (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamedContent}</ReactMarkdown>
                  )}
                  <span className="inline-block w-1.5 h-4 bg-primary ml-1 animate-pulse rounded-sm" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input bar */}
      <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-background via-background/95 to-transparent">
        <InputBar />
      </div>
    </div>
  );
}
