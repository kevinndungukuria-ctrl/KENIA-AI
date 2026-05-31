import React, { useState } from "react";
import {
  useListGeminiConversations,
  useDeleteGeminiConversation,
  useRenameGeminiConversation,
  getListGeminiConversationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, MessageSquare, Trash2, Zap, Pencil, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ChatSidebarProps {
  activeId: number | null;
  onSelect: (id: number | null) => void;
  language: string;
  onLanguageChange: (lang: string) => void;
}

export default function ChatSidebar({ activeId, onSelect, language, onLanguageChange }: ChatSidebarProps) {
  const queryClient = useQueryClient();
  const { data: conversations, isLoading } = useListGeminiConversations();
  const deleteConversation = useDeleteGeminiConversation();
  const renameConversation = useRenameGeminiConversation();

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    deleteConversation.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListGeminiConversationsQueryKey() });
        if (activeId === id) onSelect(null);
      }
    });
  };

  const startEdit = (e: React.MouseEvent, id: number, currentTitle: string) => {
    e.stopPropagation();
    setEditingId(id);
    setEditingTitle(currentTitle);
  };

  const confirmEdit = (e: React.MouseEvent | React.KeyboardEvent, id: number) => {
    e.stopPropagation();
    if (!editingTitle.trim()) return;
    renameConversation.mutate(
      { id, data: { title: editingTitle.trim() } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListGeminiConversationsQueryKey() });
          setEditingId(null);
        },
      }
    );
  };

  const cancelEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(null);
  };

  return (
    <div className="w-72 flex-shrink-0 border-r border-border/50 bg-sidebar flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-border/50 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-primary">
          <Zap size={18} />
        </div>
        <div>
          <h1 className="font-bold text-lg leading-tight tracking-tight text-foreground">KENIA</h1>
          <p className="text-[10px] text-muted-foreground uppercase tracking-widest">Powered by Kuria's INC</p>
        </div>
      </div>

      {/* Language toggle */}
      <div className="px-4 pt-3 pb-1 flex items-center gap-2">
        <span className="text-xs text-muted-foreground uppercase tracking-wider flex-1">Language</span>
        <div className="flex rounded-md overflow-hidden border border-border/50 text-xs font-medium">
          <button
            onClick={() => onLanguageChange("en")}
            className={`px-3 py-1.5 transition-colors ${language === "en" ? "bg-primary text-primary-foreground" : "bg-sidebar text-muted-foreground hover:bg-accent"}`}
          >
            EN
          </button>
          <button
            onClick={() => onLanguageChange("sw")}
            className={`px-3 py-1.5 transition-colors border-l border-border/50 ${language === "sw" ? "bg-primary text-primary-foreground" : "bg-sidebar text-muted-foreground hover:bg-accent"}`}
          >
            SW
          </button>
        </div>
      </div>

      {/* New Chat */}
      <div className="p-4 pb-2">
        <Button
          onClick={() => onSelect(null)}
          className="w-full justify-start gap-2 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary border border-primary/20"
          variant="outline"
        >
          <Plus size={16} />
          {language === "sw" ? "Mazungumzo Mapya" : "New Chat"}
        </Button>
      </div>

      {/* Conversation list */}
      <ScrollArea className="flex-1 px-2">
        <div className="space-y-1 pb-4">
          {isLoading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              {language === "sw" ? "Inapakia..." : "Loading..."}
            </div>
          ) : conversations?.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              {language === "sw" ? "Hakuna mazungumzo bado" : "No conversations yet"}
            </div>
          ) : (
            conversations?.map((conv) => (
              <div
                key={conv.id}
                onClick={() => editingId !== conv.id && onSelect(conv.id)}
                className={`group flex items-center gap-2 px-3 py-2.5 rounded-md cursor-pointer transition-all duration-200 ${
                  activeId === conv.id
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                }`}
              >
                <MessageSquare size={15} className={`flex-shrink-0 ${activeId === conv.id ? "text-primary" : "text-muted-foreground"}`} />

                {editingId === conv.id ? (
                  <div className="flex-1 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <input
                      autoFocus
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") confirmEdit(e, conv.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      className="flex-1 bg-transparent text-sm text-foreground outline-none border-b border-primary min-w-0"
                    />
                    <button onClick={(e) => confirmEdit(e, conv.id)} className="text-primary hover:text-primary/80">
                      <Check size={13} />
                    </button>
                    <button onClick={cancelEdit} className="text-muted-foreground hover:text-foreground">
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex-1 truncate text-sm">{conv.title || "New Conversation"}</div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={(e) => startEdit(e, conv.id, conv.title)}
                        className="hover:text-primary transition-colors"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={(e) => handleDelete(e, conv.id)}
                        className="hover:text-destructive transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </ScrollArea>

      {/* Swahili info footer */}
      {language === "sw" && (
        <div className="px-4 py-3 border-t border-border/50">
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            Kiswahili — lugha ya Afrika Mashariki inayozungumzwa na zaidi ya watu milioni 200 katika nchi kama Kenya, Tanzania, Uganda, na DRC.
          </p>
        </div>
      )}
    </div>
  );
}
