import React from "react";
import { 
  useListGeminiConversations, 
  useDeleteGeminiConversation,
  getListGeminiConversationsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, MessageSquare, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDistanceToNow } from "date-fns";

interface ChatSidebarProps {
  activeId: number | null;
  onSelect: (id: number | null) => void;
}

export default function ChatSidebar({ activeId, onSelect }: ChatSidebarProps) {
  const queryClient = useQueryClient();
  const { data: conversations, isLoading } = useListGeminiConversations();
  const deleteConversation = useDeleteGeminiConversation();

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    deleteConversation.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListGeminiConversationsQueryKey() });
        if (activeId === id) {
          onSelect(null);
        }
      }
    });
  };

  return (
    <div className="w-72 flex-shrink-0 border-r border-border/50 bg-sidebar flex flex-col">
      <div className="p-4 border-b border-border/50 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-primary">
          <Zap size={18} />
        </div>
        <div>
          <h1 className="font-bold text-lg leading-tight tracking-tight text-foreground">KENIA</h1>
          <p className="text-[10px] text-muted-foreground uppercase tracking-widest">Powered by Kuria's INC</p>
        </div>
      </div>
      
      <div className="p-4">
        <Button 
          onClick={() => onSelect(null)} 
          className="w-full justify-start gap-2 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary border border-primary/20"
          variant="outline"
        >
          <Plus size={16} />
          New Chat
        </Button>
      </div>

      <ScrollArea className="flex-1 px-2">
        <div className="space-y-1 pb-4">
          {isLoading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Loading...</div>
          ) : conversations?.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">No conversations yet</div>
          ) : (
            conversations?.map((conv) => (
              <div 
                key={conv.id}
                onClick={() => onSelect(conv.id)}
                className={`group flex items-center gap-2 px-3 py-3 rounded-md cursor-pointer transition-all duration-200 ${
                  activeId === conv.id 
                    ? "bg-accent text-accent-foreground" 
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                }`}
              >
                <MessageSquare size={16} className={activeId === conv.id ? "text-primary" : "text-muted-foreground"} />
                <div className="flex-1 truncate text-sm">
                  {conv.title || "New Conversation"}
                </div>
                <button 
                  onClick={(e) => handleDelete(e, conv.id)}
                  className="opacity-0 group-hover:opacity-100 hover:text-destructive transition-opacity"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
