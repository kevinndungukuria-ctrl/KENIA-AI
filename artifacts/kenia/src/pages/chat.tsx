import React, { useState } from "react";
import ChatSidebar from "@/components/chat-sidebar";
import ChatArea from "@/components/chat-area";

export default function Chat() {
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [language, setLanguage] = useState<string>(() => {
    return localStorage.getItem("kenia-language") || "en";
  });

  const handleLanguageChange = (lang: string) => {
    setLanguage(lang);
    localStorage.setItem("kenia-language", lang);
  };

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-background text-foreground dark">
      <ChatSidebar
        activeId={activeConversationId}
        onSelect={setActiveConversationId}
        language={language}
        onLanguageChange={handleLanguageChange}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <ChatArea
          conversationId={activeConversationId}
          onConversationCreated={setActiveConversationId}
          language={language}
        />
      </div>
    </div>
  );
}
