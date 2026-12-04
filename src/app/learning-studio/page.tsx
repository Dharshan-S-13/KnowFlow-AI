"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  FileText,
  GraduationCap,
  LoaderCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import AuthGuard from "@/components/auth-guard";
import { useDocuments } from "../context/DocumentContext";

type NotesMode = "quick" | "detailed";

const NOTES_LANGUAGE = "en";
const MAX_PDF_SIZE_BYTES = 100 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function renderNotes(markdown: string): ReactNode[] {
  const lines = markdown.split(/\r?\n/);
  const content: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      const HeadingTag = heading[1].length <= 2 ? "h2" : "h3";
      content.push(
        <HeadingTag
          key={`heading-${index}`}
          className={
            HeadingTag === "h2"
              ? "mt-8 text-xl font-bold tracking-tight text-slate-900 first:mt-0"
              : "mt-5 text-base font-semibold text-slate-800"
          }
        >
          {renderInline(heading[2])}
        </HeadingTag>,
      );
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*]\s+/, ""));
        index += 1;
      }
      content.push(
        <ul
          key={`list-${index}`}
          className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-slate-700 marker:text-indigo-500"
        >
          {items.map((item, itemIndex) => (
            <li key={`${index}-${itemIndex}`}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    const paragraph: string[] = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,4})\s+/.test(lines[index].trim()) &&
      !/^[-*]\s+/.test(lines[index].trim())
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    content.push(
      <p
        key={`paragraph-${index}`}
        className="mt-3 text-sm leading-7 text-slate-700"
      >
        {renderInline(paragraph.join(" "))}
      </p>,
    );
  }

  return content;
}

export default function LearningStudioPage() {
  const { documents } = useDocuments();
  const pdfDocuments = useMemo(
    () =>
      documents.filter(
        (document) =>
          document.name.toLowerCase().endsWith(".pdf") ||
          document.type.toLowerCase() === "application/pdf",
      ),
    [documents],
  );

  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [mode, setMode] = useState<NotesMode>("quick");
  const [notes, setNotes] = useState<string | null>(null);
  const [generatedMode, setGeneratedMode] = useState<NotesMode | null>(null);
  const [sourcePages, setSourcePages] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyLabel, setCopyLabel] = useState("Copy notes");

  const selectedDocument =
    pdfDocuments.find((document) => document.id === selectedDocumentId) ??
    pdfDocuments[0] ??
    null;

  function clearGeneratedNotes() {
    setNotes(null);
    setGeneratedMode(null);
    setSourcePages(null);
    setError(null);
    setCopyLabel("Copy notes");
  }

  async function generateNotes() {
    if (isLoading) {
      return;
    }

    const file = selectedDocument?.file;
    if (!selectedDocument) {
      setError("Choose a PDF from your document library first.");
      return;
    }
    if (!file) {
      setError(
        "This PDF's original file is not available in this browser session. Re-upload it from the Documents Library to generate notes.",
      );
      return;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      setError("PDF files must be 100 MB or smaller.");
      return;
    }

    setError(null);
    setIsLoading(true);
    setCopyLabel("Copy notes");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", mode);
      formData.append("language", NOTES_LANGUAGE);

      const response = await fetch(
        "http://127.0.0.1:8000/learning/study-notes",
        {
          method: "POST",
          body: formData,
        },
      );

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The notes service returned an unreadable response.");
      }

      if (!response.ok) {
        const detail =
          isRecord(payload) && typeof payload.detail === "string"
            ? payload.detail
            : undefined;
        throw new Error(
          response.status >= 500
            ? "Notes could not be generated right now. Check that the backend is running, then try again."
            : detail ?? "Notes could not be generated. Please try again.",
        );
      }

      if (!isRecord(payload) || typeof payload.notes !== "string" || !payload.notes.trim()) {
        throw new Error("The notes service returned an empty response.");
      }

      setNotes(payload.notes.trim());
      setGeneratedMode(mode);
      setSourcePages(
        typeof payload.source_pages === "number" ? payload.source_pages : null,
      );
    } catch (requestError) {
      setError(
        requestError instanceof TypeError
          ? "I couldn't connect to the backend. Check that it is running, then try again."
          : requestError instanceof Error
            ? requestError.message
            : "Something went wrong. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function copyNotes() {
    if (!notes) {
      return;
    }
    try {
      await navigator.clipboard.writeText(notes);
      setCopyLabel("Copied");
    } catch {
      setError("Could not copy notes. Check clipboard permissions and try again.");
    }
  }

  return (
    <AuthGuard>
      <main className="min-h-screen bg-[#f7f8fc] px-5 py-7 text-slate-900 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <Link
            href="/"
            className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-indigo-600"
          >
            <ArrowLeft size={16} />
            Back to Dashboard
          </Link>

          <header className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                <GraduationCap size={15} />
                Learning Studio
              </div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Turn a PDF into study notes.
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                Choose a document from your library and build source-grounded
                notes you can revise or copy.
              </p>
            </div>
          </header>

          <div className="grid items-start gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <BookOpen size={21} />
                </div>
                <div>
                  <h2 className="font-bold">Build your notes</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Select a source and note style
                  </p>
                </div>
              </div>

              <label
                htmlFor="learning-document"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Source document
              </label>
              {pdfDocuments.length > 0 ? (
                <select
                  id="learning-document"
                  value={selectedDocument?.id ?? ""}
                  disabled={isLoading}
                  onChange={(event) => {
                    setSelectedDocumentId(event.target.value);
                    clearGeneratedNotes();
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
                >
                  {pdfDocuments.map((document) => (
                    <option key={document.id} value={document.id}>
                      {document.name}
                      {document.file ? "" : " — re-upload required"}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-slate-700">
                    No PDFs in your library
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Add a PDF to Documents Library before generating study
                    notes.
                  </p>
                  <Link
                    href="/documents"
                    className="mt-3 inline-flex min-h-10 items-center rounded-lg px-1 text-sm font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    Open Documents Library
                  </Link>
                </div>
              )}

              {selectedDocument && !selectedDocument.file && (
                <div className="mt-3 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <p>
                    This library entry has no local PDF attached. Files are not
                    stored permanently; re-upload it from the{" "}
                    <Link
                      href="/documents"
                      className="font-semibold underline underline-offset-2"
                    >
                      Documents Library
                    </Link>
                    .
                  </p>
                </div>
              )}

              <fieldset className="mt-6">
                <legend className="mb-2 text-sm font-semibold text-slate-700">
                  Note style
                </legend>
                <div className="grid gap-2">
                  {[
                    {
                      value: "quick" as const,
                      title: "Quick Notes",
                      description: "Key ideas in concise revision bullets",
                    },
                    {
                      value: "detailed" as const,
                      title: "Detailed Notes",
                      description: "Structured explanations by chapter and topic",
                    },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={mode === option.value}
                      disabled={isLoading}
                      onClick={() => {
                        setMode(option.value);
                        clearGeneratedNotes();
                      }}
                      className={`rounded-xl border p-3 text-left transition ${
                        mode === option.value
                          ? "border-indigo-300 bg-indigo-50/70 ring-2 ring-indigo-100"
                          : "border-slate-200 hover:border-indigo-200 hover:bg-slate-50"
                      }`}
                    >
                      <span className="block text-sm font-semibold text-slate-800">
                        {option.title}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">
                        {option.description}
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="mt-5 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
                Notes use extracted PDF text only and include page references
                where available. Uploaded PDF bytes are processed in memory and
                are not stored permanently.
              </div>

              <button
                type="button"
                onClick={() => void generateNotes()}
                disabled={isLoading || !selectedDocument?.file}
                className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLoading ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : notes ? (
                  <RefreshCw size={17} />
                ) : (
                  <Sparkles size={17} />
                )}
                {isLoading
                  ? "Generating notes..."
                  : notes
                    ? "Regenerate notes"
                    : `Generate ${mode === "quick" ? "Quick" : "Detailed"} Notes`}
              </button>
            </section>

            <section className="min-h-[520px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:px-7">
                <div>
                  <h2 className="font-bold text-slate-900">Your study notes</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {notes && generatedMode
                      ? `${generatedMode === "quick" ? "Quick" : "Detailed"} notes${sourcePages ? ` · ${sourcePages} source pages` : ""}`
                      : "Generated notes will appear here"}
                  </p>
                </div>
                {notes && (
                  <button
                    type="button"
                    onClick={() => void copyNotes()}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    {copyLabel === "Copied" ? (
                      <Check size={16} />
                    ) : (
                      <Copy size={16} />
                    )}
                    {copyLabel}
                  </button>
                )}
              </div>

              <div className="p-5 sm:p-7">
                {error && (
                  <div
                    role="alert"
                    className="mb-5 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800"
                  >
                    <AlertCircle size={18} className="mt-0.5 shrink-0" />
                    <p>{error}</p>
                  </div>
                )}

                {isLoading && !notes ? (
                  <div
                    className="flex min-h-[360px] flex-col items-center justify-center text-center"
                    role="status"
                    aria-live="polite"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                      <LoaderCircle size={27} className="animate-spin" />
                    </div>
                    <h3 className="mt-5 font-semibold text-slate-800">
                      Reading your document
                    </h3>
                    <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
                      Extracting page text and organizing it into{" "}
                      {mode === "quick" ? "revision bullets" : "study topics"}.
                    </p>
                  </div>
                ) : notes ? (
                  <article className="max-w-3xl">{renderNotes(notes)}</article>
                ) : (
                  <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-indigo-600 shadow-sm">
                      {pdfDocuments.length ? (
                        <FileText size={25} />
                      ) : (
                        <BookOpen size={25} />
                      )}
                    </div>
                    <h3 className="mt-5 font-semibold text-slate-800">
                      {pdfDocuments.length
                        ? "Ready when you are"
                        : "Start with a PDF"}
                    </h3>
                    <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
                      {pdfDocuments.length
                        ? "Choose Quick Notes or Detailed Notes, then generate a source-grounded study guide."
                        : "Upload a text-based PDF to your document library. Scanned image PDFs are not supported yet."}
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>
    </AuthGuard>
  );
}
