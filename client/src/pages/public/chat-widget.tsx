// ============================================================================
// CHAT WIDGET — Primary Booking Interface (AI-First Design)
// ============================================================================
// This is the main way prospects schedule tours. The widget connects to the
// chatToolsService backend, which uses OpenAI function calling to:
//   1. Search properties and show unit details
//   2. Check property-level availability (agent time slots)
//   3. Collect prospect info (name, phone, email, preferences)
//   4. Book a property tour with an available agent
//   5. Send dual notifications (email + SMS to prospect AND agent)
//
// The widget appears on all public pages and is triggered from unit pages
// via the "Schedule a Tour" button.
// ============================================================================

import { useState, useRef, useEffect, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { MessageCircle, X, Send, Loader2 } from "lucide-react";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    const handler = () => handleOpen();
    window.addEventListener("open-chat", handler);
    return () => window.removeEventListener("open-chat", handler);
  }, [sessionId]);

  const startMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/public/chat/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("Failed to start chat");
      const data = await res.json();
      return data.data || data;
    },
    onSuccess: (data: { sessionId: string; greeting: string }) => {
      setSessionId(data.sessionId);
      setMessages([{ role: "assistant", content: data.greeting }]);
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (message: string) => {
      const res = await fetch("/api/public/chat/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message }),
      });
      if (!res.ok) throw new Error("Failed to send message");
      const data = await res.json();
      return data.data || data;
    },
    onSuccess: (data: { reply: string }) => {
      setMessages(prev => [...prev, { role: "assistant", content: data.reply }]);
    },
    onError: () => {
      setMessages(prev => [...prev, { role: "assistant", content: "Sorry, I had trouble processing that. Please try again." }]);
    },
  });

  const handleOpen = () => {
    setIsOpen(true);
    if (!sessionId) {
      startMutation.mutate();
    }
  };

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || !sessionId || sendMutation.isPending) return;
    setMessages(prev => [...prev, { role: "user", content: trimmed }]);
    setInput("");
    sendMutation.mutate(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const renderInlineFormatting = (text: string, keyPrefix: string) => {
    const parts: React.ReactNode[] = [];
    let remaining = text;
    let partIndex = 0;

    while (remaining.length > 0) {
      const boldMatch = remaining.match(/\*\*(.+?)\*\*/);
      if (boldMatch && boldMatch.index !== undefined) {
        if (boldMatch.index > 0) {
          parts.push(<span key={`${keyPrefix}-${partIndex++}`}>{remaining.slice(0, boldMatch.index)}</span>);
        }
        parts.push(<strong key={`${keyPrefix}-${partIndex++}`} className="font-semibold">{boldMatch[1]}</strong>);
        remaining = remaining.slice(boldMatch.index + boldMatch[0].length);
      } else {
        parts.push(<span key={`${keyPrefix}-${partIndex++}`}>{remaining}</span>);
        break;
      }
    }
    return parts;
  };

  const formatMessage = (content: string, role: "user" | "assistant") => {
    if (role === "user") {
      return <span>{content}</span>;
    }

    const lines = content.split("\n");
    const elements: React.ReactNode[] = [];
    let listItems: React.ReactNode[] = [];
    let listType: "ul" | "ol" | null = null;
    let lineIndex = 0;

    const flushList = () => {
      if (listItems.length > 0 && listType) {
        const ListTag = listType;
        const className = listType === "ul"
          ? "list-disc pl-4 my-1 space-y-0.5"
          : "list-decimal pl-4 my-1 space-y-0.5";
        elements.push(<ListTag key={`list-${lineIndex}`} className={className}>{listItems}</ListTag>);
        listItems = [];
        listType = null;
      }
    };

    for (const line of lines) {
      lineIndex++;
      const trimmed = line.trim();

      if (!trimmed) {
        flushList();
        elements.push(<div key={`br-${lineIndex}`} className="h-1.5" />);
        continue;
      }

      const bulletMatch = trimmed.match(/^[-•]\s+(.+)/);
      if (bulletMatch) {
        if (listType !== "ul") flushList();
        listType = "ul";
        listItems.push(<li key={`li-${lineIndex}`}>{renderInlineFormatting(bulletMatch[1], `li-${lineIndex}`)}</li>);
        continue;
      }

      const numberedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)/);
      if (numberedMatch) {
        if (listType !== "ol") flushList();
        listType = "ol";
        listItems.push(<li key={`li-${lineIndex}`}>{renderInlineFormatting(numberedMatch[2], `li-${lineIndex}`)}</li>);
        continue;
      }

      flushList();

      if (trimmed.startsWith("### ")) {
        elements.push(<p key={`h-${lineIndex}`} className="font-semibold text-xs uppercase tracking-wide text-gray-500 mt-2 mb-0.5">{trimmed.slice(4)}</p>);
      } else if (trimmed.startsWith("## ") || trimmed.startsWith("# ")) {
        const headerText = trimmed.replace(/^#+\s+/, "");
        elements.push(<p key={`h-${lineIndex}`} className="font-bold mt-1.5 mb-0.5">{headerText}</p>);
      } else {
        elements.push(<p key={`p-${lineIndex}`} className="my-0.5">{renderInlineFormatting(trimmed, `p-${lineIndex}`)}</p>);
      }
    }

    flushList();
    return <div className="chat-formatted">{elements}</div>;
  };

  if (!isOpen) {
    return (
      <button
        onClick={handleOpen}
        data-testid="button-open-chat"
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-full bg-blue-600 px-5 py-3 text-white shadow-lg hover:bg-blue-700 transition-all hover:scale-105 active:scale-95"
      >
        <MessageCircle className="h-5 w-5" />
        <span className="text-sm font-medium">Chat with us</span>
      </button>
    );
  }

  return (
    <div
      className="fixed bottom-6 right-6 z-50 flex flex-col w-[380px] h-[520px] rounded-2xl bg-white shadow-2xl border border-gray-200 overflow-hidden"
      data-testid="chat-widget"
    >
      <div className="flex items-center justify-between px-4 py-3 bg-blue-600 text-white">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5" />
          <span className="font-semibold text-sm">AI Leasing Assistant</span>
        </div>
        <button
          onClick={() => setIsOpen(false)}
          data-testid="button-close-chat"
          className="p-1 hover:bg-blue-700 rounded-full transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50">
        {startMutation.isPending && (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            data-testid={`chat-message-${msg.role}-${i}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "bg-blue-600 text-white rounded-br-md"
                  : "bg-white text-gray-800 border border-gray-200 rounded-bl-md shadow-sm"
              }`}
            >
              {formatMessage(msg.content, msg.role)}
            </div>
          </div>
        ))}

        {sendMutation.isPending && (
          <div className="flex justify-start" data-testid="chat-typing-indicator">
            <div className="bg-white text-gray-500 border border-gray-200 rounded-2xl rounded-bl-md px-4 py-2.5 text-sm shadow-sm">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="border-t border-gray-200 bg-white p-3">
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message..."
            disabled={!sessionId || sendMutation.isPending}
            data-testid="input-chat-message"
            className="flex-1 rounded-full border border-gray-300 px-4 py-2 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:opacity-50"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || !sessionId || sendMutation.isPending}
            data-testid="button-send-chat"
            className="rounded-full bg-blue-600 p-2 text-white hover:bg-blue-700 disabled:opacity-50 disabled:hover:bg-blue-600 transition-colors"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
