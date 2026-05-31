import React, { useState, useRef, useEffect } from "react";
import { 
  useGetGeminiConversation, 
  useCreateGeminiConversation,
  getListGeminiConversationsQueryKey,
  getGetGeminiConversationQueryKey,
  getListGeminiMessagesQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Send, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface ChatAreaProps {
  conversationId: number | null;
  onConversationCreated: (id: number) => void;
}

export default function ChatArea({ conversationId, onConversationCreated }: ChatAreaProps) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedContent, setStreamedContent] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  
  const { data: conversation, isLoading } = useGetGeminiConversation(conversationId || 0, {
    query: {
      enabled: !!conversationId,
      queryKey: getGetGeminiConversationQueryKey(conversationId || 0)
    }
  });

  const createConversation = useCreateGeminiConversation();
  
  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversation?.messages, streamedContent, isStreaming]);

  const handleSend = async () => {
    if (!input.trim() || isStreaming) return;
    
    const userMessage = input.trim();
    setInput("");
    
    let targetConversationId = conversationId;
    
    // Create new conversation if needed
    if (!targetConversationId) {
      const title = userMessage.slice(0, 50) + (userMessage.length > 50 ? "..." : "");
      try {
        const newConv = await createConversation.mutateAsync({ data: { title } });
        targetConversationId = newConv.id;
        onConversationCreated(newConv.id);
        queryClient.invalidateQueries({ queryKey: getListGeminiConversationsQueryKey() });
      } catch (err) {
        console.error("Failed to create conversation", err);
        return;
      }
    }
    
    // Optimistically add user message to UI
    if (targetConversationId) {
      queryClient.setQueryData(getGetGeminiConversationQueryKey(targetConversationId), (old: any) => {
        if (!old) return old;
        return {
          ...old,
          messages: [
            ...old.messages,
            { id: Date.now(), conversationId: targetConversationId, role: "user", content: userMessage, createdAt: new Date().toISOString() }
          ]
        };
      });
      
      // Start streaming response
      setIsStreaming(true);
      setStreamedContent("");
      
      try {
        const BASE = import.meta.env.BASE_URL;
        const response = await fetch(`${BASE}api/gemini/conversations/${targetConversationId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: userMessage }),
        });
        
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
                if (data.content) {
                  setStreamedContent(prev => prev + data.content);
                }
              } catch (e) {
                // ignore parse errors for partial chunks
              }
            }
          }
        }
        
      } catch (err) {
        console.error("Streaming error", err);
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

  if (!conversationId && !isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center h-full p-8 text-center animate-in fade-in zoom-in duration-500">
        <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-6 shadow-[0_0_40px_-10px_rgba(var(--primary),0.3)]">
          <Zap size={40} className="drop-shadow-md" />
        </div>
        <h2 className="text-3xl font-bold tracking-tight mb-2">Welcome to KENIA</h2>
        <p className="text-muted-foreground max-w-md mb-12">
          Powered by Kuria's INC. Your next-gen intelligence cockpit is ready.
        </p>
        
        <div className="w-full max-w-2xl relative group">
          <Input 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Start a new conversation..." 
            className="h-14 px-6 text-lg bg-sidebar/50 border-border/50 focus-visible:ring-primary shadow-xl rounded-xl pr-14 transition-all"
          />
          <Button 
            size="icon" 
            className="absolute right-2 top-2 h-10 w-10 rounded-lg opacity-80 hover:opacity-100 transition-opacity"
            onClick={handleSend}
            disabled={!input.trim()}
          >
            <Send size={18} />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-background relative">
      <div className="flex-1 overflow-y-auto" ref={scrollRef}>
        <div className="max-w-4xl mx-auto p-4 md:p-8 space-y-8 pb-32">
          {conversation?.messages?.map((msg) => (
            <div 
              key={msg.id} 
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"} animate-in fade-in slide-in-from-bottom-2`}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {msg.role === "user" ? "You" : "KENIA"}
                </span>
              </div>
              <div 
                className={`max-w-[85%] rounded-2xl px-5 py-4 ${
                  msg.role === "user" 
                    ? "bg-primary/10 text-foreground border border-primary/20 rounded-tr-sm" 
                    : "bg-sidebar/50 text-foreground border border-border/50 rounded-tl-sm prose-invert prose-p:leading-relaxed prose-pre:bg-black/50 prose-pre:border prose-pre:border-border/50"
                }`}
              >
                {msg.role === "user" ? (
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                ) : (
                  <div className="markdown-content prose dark:prose-invert max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                )}
              </div>
            </div>
          ))}
          
          {isStreaming && (
            <div className="flex flex-col items-start animate-in fade-in">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider text-primary">
                  KENIA
                </span>
              </div>
              <div className="max-w-[85%] rounded-2xl px-5 py-4 bg-sidebar/50 text-foreground border border-primary/30 rounded-tl-sm shadow-[0_0_15px_-5px_rgba(var(--primary),0.2)]">
                <div className="markdown-content prose dark:prose-invert max-w-none">
                  {streamedContent ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {streamedContent}
                    </ReactMarkdown>
                  ) : null}
                  <span className="typing-cursor inline-block w-2 h-4 bg-primary ml-1 animate-pulse"></span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      
      <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-background via-background to-transparent">
        <div className="max-w-4xl mx-auto relative">
          <Input 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type your message..." 
            className="h-14 px-6 text-lg bg-sidebar border-border/50 focus-visible:ring-primary shadow-2xl rounded-xl pr-14"
            disabled={isStreaming}
          />
          <Button 
            size="icon" 
            className="absolute right-2 top-2 h-10 w-10 rounded-lg"
            onClick={handleSend}
            disabled={!input.trim() || isStreaming}
          >
            <Send size={18} />
          </Button>
        </div>
      </div>
    </div>
  );
}
