import React, { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import ChatSidebar from "@/components/chat-sidebar";
import ChatArea from "@/components/chat-area";

export default function Chat() {
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  
  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-background text-foreground dark">
      <ChatSidebar 
        activeId={activeConversationId} 
        onSelect={setActiveConversationId} 
      />
      <div className="flex-1 flex flex-col min-w-0">
        <ChatArea 
          conversationId={activeConversationId} 
          onConversationCreated={setActiveConversationId} 
        />
      </div>
    </div>
  );
}
