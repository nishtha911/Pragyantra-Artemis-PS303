"use client";

import { Send, UploadCloud, FileText, Bot, User, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { mentorQuery, uploadNotes } from "../lib/api";
import { useLearnIQStore } from "../lib/store";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: string[];
}

interface UploadedFile {
  file_id: string;
  filename: string;
}

function isNonAnswerContent(text: string): boolean {
  const lower = text.toLowerCase();
  const markers = [
    "cannot answer",
    "can't answer",
    "do not contain information",
    "based on the provided documents",
    "insufficient information",
  ];
  return markers.some((marker) => lower.includes(marker));
}

function toSourceLabels(documents: any[] | undefined): string[] {
  if (!Array.isArray(documents)) return [];
  const labels = documents
    .map((d) => d?.file?.name || d?.meta?.file_name || d?.name)
    .filter((name): name is string => typeof name === "string" && name.trim().length > 0);
  return [...new Set(labels)].slice(0, 4);
}

export default function MentorChat() {
  const sessionId = useLearnIQStore((state) => state.sessionId);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content: "Hello! I'm your LearnIQ Mentor. Upload any PDFs or notes, and I can answer deep technical questions based directly on your materials."
    }
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSend() {
    if (!input.trim() || isLoading) return;
    
    const userMsg: Message = { id: Date.now().toString(), role: "user", content: input.trim() };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    try {
      const resp = await mentorQuery(sessionId ?? "", userMsg.content);
      const answer = resp.answer || "I received your query but the response was empty.";
      const showSources = !isNonAnswerContent(answer);
      
      const aiMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: answer,
        sources: showSources ? toSourceLabels(resp.documents as any[]) : []
      };
      
      setMessages(prev => [...prev, aiMsg]);
    } catch (error: any) {
      const errMsgs: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: `Error: ${error.message || "Failed to contact Mentor."}`,
      };
      setMessages(prev => [...prev, errMsgs]);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleUpload(file: File) {
    setIsUploading(true);
    try {
      const result = await uploadNotes(file);
      setUploadedFiles((prev) => [...prev, { file_id: result.file_id, filename: file.name }]);
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString(),
          role: "assistant",
          content: `Indexed ${file.name}. Ask me anything about it.`,
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString(),
          role: "assistant",
          content: error instanceof Error ? error.message : "Upload failed.",
        },
      ]);
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="flex h-full w-full max-w-4xl flex-col bg-void mx-auto border-x border-white/[0.05]">
      {/* Mentor Header */}
      <div className="flex items-center justify-between border-b border-white/[0.05] p-5">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Bot className="h-6 w-6 text-violet-400" />
            Study Mentor
          </h2>
          <p className="text-sm text-zinc-400 mt-1">Upload notes context, then ask away.</p>
        </div>
      </div>

      <div className="border-b border-white/[0.05] p-5 space-y-4">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/[0.1] bg-white/[0.02] px-4 py-6 text-sm text-zinc-400 transition-colors hover:border-violet-500/40 hover:bg-violet-500/5">
          <UploadCloud className="h-5 w-5 text-violet-400" />
          <span>{isUploading ? "Uploading..." : "Upload PDFs or notes"}</span>
          <input
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleUpload(file);
                e.currentTarget.value = "";
              }
            }}
          />
        </label>

        {uploadedFiles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {uploadedFiles.map((file) => (
              <span key={file.file_id} className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.03] px-3 py-1 text-xs text-zinc-300">
                <FileText className="h-3 w-3 text-violet-400" />
                {file.filename}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {messages.map((m) => (
          <div key={m.id} className={`flex gap-4 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${m.role === "assistant" ? "bg-violet-500/10 text-violet-400" : "bg-zinc-800 text-zinc-400"}`}>
              {m.role === "assistant" ? <Bot className="h-5 w-5" /> : <User className="h-5 w-5" />}
            </div>
            
            <div className={`flex max-w-[80%] flex-col gap-2 ${m.role === "user" ? "items-end" : "items-start"}`}>
              <div className={`rounded-2xl px-5 py-3.5 text-[15px] leading-relaxed shadow-sm ${m.role === "user" ? "bg-violet-600 text-white" : "glass-card text-zinc-200"}`}>
                 {m.content}
              </div>

              {/* Show Haystack Sources Document Chips */}
              {m.sources && m.sources.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-1">
                  {m.sources.map((src, i) => (
                    <div key={i} className="flex items-center gap-1.5 rounded-md bg-white/[0.03] px-2 py-1 text-[11px] text-zinc-500 border border-white/[0.05]">
                      <FileText className="h-3 w-3" />
                      {src}
                    </div>
                  ))}
                </div>
              )}

              {m.role === "assistant" && (
                <button type="button" className="inline-flex items-center gap-1 rounded-full border border-violet-500/20 bg-violet-500/5 px-3 py-1 text-[11px] font-medium text-violet-300 transition-colors hover:bg-violet-500/10">
                  <Sparkles className="h-3 w-3" />
                  Test me on this?
                </button>
              )}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex gap-4">
             <div className="flex h-10 w-10 bg-violet-500/10 text-violet-400 shrink-0 items-center justify-center rounded-xl">
               <div className="h-4 w-4 animate-spin-slow rounded-full border-2 border-violet-500/30 border-t-violet-500" />
             </div>
             <div className="glass-card flex items-center rounded-2xl px-5 py-3.5 text-[15px]">
               <span className="animate-pulse">Thinking...</span>
             </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Chat Input */}
      <div className="p-5 border-t border-white/[0.05]">
        <div className="relative flex items-center">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleSend()}
            placeholder="Ask your mentor a question..."
            className="w-full bg-white/[0.03] border border-white/[0.06] rounded-xl pl-4 pr-12 py-3.5 text-sm text-white focus:outline-none focus:border-violet-500/50 transition-colors"
          />
          <button
            title="Send"
            onClick={handleSend}
            disabled={!input.trim() || isLoading}
            className="absolute right-2 flex items-center justify-center h-8 w-8 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Send className="h-4 w-4 text-white" />
          </button>
        </div>
      </div>
    </div>
  );
}
