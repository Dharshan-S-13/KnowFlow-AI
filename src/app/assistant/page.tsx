
"use client";

import {
  ChangeEvent,
  FormEvent,
  KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Send,
  Paperclip,
  X,
  Sparkles,
  MessageSquare,
  Plus,
  BookOpen,
  Settings2,
  LoaderCircle,
} from "lucide-react";
import AuthGuard from "@/components/auth-guard";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachmentName?: string;
};

const MAX_PDF_SIZE_BYTES = 100 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export default function AssistantPage() {
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const sendMessage = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const text = message.trim();

    if (!text || isLoading) {
      return;
    }

    const attachment = selectedPdf;
    setMessages((currentMessages) => [
      ...currentMessages,
      {
        id: crypto.randomUUID(),
        role: "user",
        content: text,
        attachmentName: attachment?.name,
      },
    ]);
    setMessage("");
    setError(null);
    setIsLoading(true);

    try {
      const history = messages.map(({ role, content }) => ({ role, content }));
      let requestBody: FormData | string;
      if (attachment) {
        const formData = new FormData();
        formData.append("message", text);
        formData.append("history", JSON.stringify(history));
        formData.append("file", attachment);
        requestBody = formData;
      } else {
        requestBody = JSON.stringify({
          message: text,
          history,
        });
      }
      const response = await fetch(
        `http://127.0.0.1:8000/chat${attachment ? "/with-pdf" : ""}`,
        {
          method: "POST",
          ...(typeof requestBody === "string"
            ? { headers: { "Content-Type": "application/json" } }
            : {}),
          body: requestBody,
        },
      );

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The assistant returned an unreadable response.");
      }

      if (!response.ok) {
        const detail =
          isRecord(payload) && typeof payload.detail === "string"
            ? payload.detail
            : undefined;
        throw new Error(
          response.status >= 500
            ? "The assistant couldn't respond just now. Check the backend configuration, then try again."
            : detail ?? "Your message couldn't be sent. Please try again.",
        );
      }

      const reply =
        isRecord(payload) ? payload.reply ?? payload.response : undefined;
      if (typeof reply !== "string" || !reply.trim()) {
        throw new Error("The assistant returned an unexpected response.");
      }

      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: reply.trim(),
        },
      ]);
      if (attachment) {
        setSelectedPdf(null);
      }
    } catch (requestError) {
      setError(
        requestError instanceof TypeError
          ? "I couldn't connect to the backend. Check that it is running, then try again."
          : requestError instanceof Error
            ? requestError.message
            : "Something went wrong. Please try sending your message again.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleMessageKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const handlePdfSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) {
      return;
    }

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setSelectedPdf(null);
      setError("Only PDF files can be attached.");
      return;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      setSelectedPdf(null);
      setError("PDF files must be 100 MB or smaller.");
      return;
    }

    setSelectedPdf(file);
    setError(null);
  };

  const formatFileSize = (size: number) =>
    size >= 1024 * 1024
      ? `${(size / (1024 * 1024)).toFixed(1)} MB`
      : `${(size / 1024).toFixed(1)} KB`;

  const startNewConversation = () => {
    setMessages([]);
    setMessage("");
    setSelectedPdf(null);
    setError(null);
  };

  return (
    <AuthGuard>
      <main className="flex min-h-screen bg-[#f7f8fc] text-slate-900">

        {/* Sidebar */}
        <aside className="hidden w-72 flex-col border-r border-slate-200 bg-white p-5 md:flex">

          <Link
            href="/"
            className="mb-8 flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-indigo-600"
          >
            <ArrowLeft size={17} />
            Back to Dashboard
          </Link>

          <div className="mb-8 flex items-center gap-3">
            <div className="rounded-xl bg-indigo-600 p-2.5 text-white">
              <Bot size={23} />
            </div>

            <div>
              <h1 className="font-bold">KnowFlow AI</h1>
              <p className="text-xs text-slate-400">
                AI Assistant
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={startNewConversation}
            disabled={isLoading}
            className="mb-6 flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Plus size={17} />
            New conversation
          </button>

          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
            Workspace
          </p>

          <div className="space-y-2">
            <div className="flex items-center gap-3 rounded-xl bg-indigo-50 px-3 py-3 text-sm font-medium text-indigo-700">
              <MessageSquare size={17} />
              New chat
            </div>

            <Link
              href="/documents"
              className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-600 hover:bg-slate-50"
            >
              <BookOpen size={17} />
              My documents
            </Link>
          </div>

          <div className="mt-auto border-t border-slate-100 pt-4">
            <div className="flex items-center gap-3 px-2 text-sm text-slate-500">
              <Settings2 size={18} />
              AI settings
            </div>
          </div>
        </aside>

        {/* Main Chat */}
        <section className="flex min-w-0 flex-1 flex-col">

          {/* Header */}
          <header className="flex h-16 items-center border-b border-slate-200 bg-white px-5 sm:px-8">

            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600 md:hidden">
                <Bot size={20} />
              </div>

              <div>
                <h2 className="font-semibold">
                  AI Assistant
                </h2>
                <p className="text-xs text-slate-400">
                  Your personal learning companion
                </p>
              </div>
            </div>

          </header>

          {/* Chat Content */}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-8 sm:py-10">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center">
                <div className="mb-6 rounded-2xl bg-indigo-600 p-4 text-white shadow-lg shadow-indigo-200">
                  <Sparkles size={32} />
                </div>

                <h1 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">
                  What would you like to learn?
                </h1>

                <p className="mt-3 max-w-lg text-center text-sm leading-6 text-slate-500">
                  Ask questions about your documents, understand difficult
                  concepts, and discover new ideas with KnowFlow AI.
                </p>

                {/* Suggestion Cards */}
                <div className="mt-10 grid w-full max-w-3xl gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      setMessage("Summarize my uploaded documents.")
                    }
                    className="rounded-2xl border border-slate-200 bg-white p-5 text-left transition hover:border-indigo-300 hover:shadow-md"
                  >
                    <BookOpen className="mb-3 text-indigo-600" size={21} />
                    <p className="text-sm font-semibold">
                      Summarize my documents
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Get the important points quickly.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setMessage("Explain a difficult topic in simple words.")
                    }
                    className="rounded-2xl border border-slate-200 bg-white p-5 text-left transition hover:border-indigo-300 hover:shadow-md"
                  >
                    <Sparkles className="mb-3 text-indigo-600" size={21} />
                    <p className="text-sm font-semibold">
                      Explain a difficult topic
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Learn concepts step by step.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setMessage("Create exam questions from my documents.")
                    }
                    className="rounded-2xl border border-slate-200 bg-white p-5 text-left transition hover:border-indigo-300 hover:shadow-md"
                  >
                    <MessageSquare className="mb-3 text-indigo-600" size={21} />
                    <p className="text-sm font-semibold">
                      Generate exam questions
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Prepare for your next examination.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setMessage("Create revision notes from my documents.")
                    }
                    className="rounded-2xl border border-slate-200 bg-white p-5 text-left transition hover:border-indigo-300 hover:shadow-md"
                  >
                    <BookOpen className="mb-3 text-indigo-600" size={21} />
                    <p className="text-sm font-semibold">
                      Create revision notes
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Turn learning materials into notes.
                    </p>
                  </button>
                </div>
              </div>
            ) : (
              <div
                className="mx-auto flex w-full max-w-3xl flex-col gap-5"
                role="log"
                aria-live="polite"
                aria-label="Conversation"
              >
                {messages.map((chatMessage) => (
                  <div
                    key={chatMessage.id}
                    className={`flex ${
                      chatMessage.role === "user"
                        ? "justify-end"
                        : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[75%] ${
                        chatMessage.role === "user"
                          ? "bg-indigo-600 text-white"
                          : "border border-slate-200 bg-white text-slate-800 shadow-sm"
                      }`}
                    >
                      {chatMessage.content}
                      {chatMessage.attachmentName && (
                        <span className="mt-2 block text-xs text-indigo-100">
                          Attached: {chatMessage.attachmentName}
                        </span>
                      )}
                    </div>
                  </div>
                ))}

                {isLoading && (
                  <div
                    className="flex items-center gap-2 self-start rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 shadow-sm"
                    role="status"
                    aria-label="AI is responding"
                  >
                    <LoaderCircle
                      size={16}
                      className="animate-spin text-indigo-600"
                    />
                    Thinking...
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Message Input */}
          <div className="border-t border-slate-200 bg-white px-5 py-5 sm:px-8">

            <div className="mx-auto max-w-3xl">

              {error && (
                <p
                  className="mb-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
                  role="alert"
                >
                  <AlertCircle size={18} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </p>
              )}

              {selectedPdf && (
                <div
                  className="mb-3 flex items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2.5"
                  role="status"
                  aria-label="PDF attachment selected"
                >
                  <Paperclip
                    size={17}
                    className="shrink-0 text-indigo-600"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">
                      {selectedPdf.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      PDF · {formatFileSize(selectedPdf.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => setSelectedPdf(null)}
                    className="rounded-lg p-2 text-slate-500 hover:bg-white hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={`Remove ${selectedPdf.name}`}
                    title="Remove attachment"
                  >
                    <X size={17} />
                  </button>
                </div>
              )}

              <form
                onSubmit={(event) => void sendMessage(event)}
                className="flex items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 shadow-sm"
              >
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handlePdfSelection}
                  className="sr-only"
                  aria-label="Choose a PDF to attach"
                />
                <button
                  type="button"
                  disabled={isLoading}
                  className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                  title="Attach a PDF"
                  aria-label="Attach a PDF"
                  onClick={() => pdfInputRef.current?.click()}
                >
                  <Paperclip size={20} />
                </button>

                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  onKeyDown={handleMessageKeyDown}
                  placeholder="Ask anything about your learning materials..."
                  rows={2}
                  aria-label="Your message"
                  className="max-h-36 min-h-12 flex-1 resize-none bg-transparent py-2 text-sm outline-none"
                />

                <button
                  type="submit"
                  disabled={!message.trim() || isLoading}
                  className="rounded-xl bg-indigo-600 p-3 text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
                  title="Send message"
                  aria-label="Send message"
                >
                  <Send size={18} />
                </button>
              </form>

              <p className="mt-3 text-center text-[11px] text-slate-400">
                KnowFlow AI can make mistakes. Verify important information.
              </p>

            </div>
          </div>

        </section>
      </main>
    </AuthGuard>
  );
}
