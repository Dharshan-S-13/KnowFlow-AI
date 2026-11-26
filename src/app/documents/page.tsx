
"use client";

import { useDocuments } from "../context/DocumentContext";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Search,
  FileText,
  FileImage,
  FileSpreadsheet,
  Presentation,
  Music,
  Video,
  Trash2,
  Upload,
  FolderOpen,
} from "lucide-react";
import AuthGuard from "@/components/auth-guard";

export default function DocumentsPage() {
  const { documents, addDocuments, removeDocument } = useDocuments();

  const [search, setSearch] = useState("");

  // Debug: Check documents received from shared context
  useEffect(() => {
    console.log("Documents Page Context:", documents);
    console.log("Documents Page Count:", documents.length);
  }, [documents]);

  const filteredDocuments = useMemo(
    () =>
      documents.filter((doc) =>
        doc.name.toLowerCase().includes(search.toLowerCase())
      ),
    [documents, search]
  );

  const getIcon = (fileName: string) => {
    const extension = fileName.split(".").pop()?.toLowerCase() || "";

    if (["jpg", "jpeg", "png", "webp", "tiff"].includes(extension))
      return FileImage;

    if (["xls", "xlsx", "csv", "tsv", "ods"].includes(extension))
      return FileSpreadsheet;

    if (["ppt", "pptx", "odp"].includes(extension))
      return Presentation;

    if (["mp3", "wav", "m4a", "aac"].includes(extension))
      return Music;

    if (["mp4", "mov", "webm"].includes(extension))
      return Video;

    return FileText;
  };

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0) return;

    const MAX_FILE_SIZE = 100 * 1024 * 1024;

    const allowedExtensions = new Set([
      ".pdf", ".doc", ".docx", ".txt", ".rtf",
      ".odt", ".md", ".ppt", ".pptx", ".odp",
      ".xls", ".xlsx", ".csv", ".tsv", ".ods",
      ".jpg", ".jpeg", ".png", ".webp", ".tiff",
      ".mp3", ".wav", ".m4a", ".aac",
      ".mp4", ".mov", ".webm",
      ".html", ".json", ".xml",
    ]);

    const valid: File[] = [];
    let oversized = 0;
    let unsupported = 0;

    Array.from(files).forEach((file) => {
      const extension = file.name
        .slice(file.name.lastIndexOf("."))
        .toLowerCase();

      if (file.size > MAX_FILE_SIZE) {
        oversized++;
      } else if (!allowedExtensions.has(extension)) {
        unsupported++;
      } else {
        valid.push(file);
      }
    });

    const messages: string[] = [];

    if (valid.length > 0) {
      try {
        await addDocuments(valid);
        messages.push(`${valid.length} file(s) added`);
      } catch (error) {
        console.error("Document upload error:", error);
        messages.push("Could not save documents. Please try again.");
      }
    }

    if (oversized > 0) {
      messages.push(`${oversized} file(s) exceeded 100 MB`);
    }

    if (unsupported > 0) {
      messages.push(`${unsupported} unsupported file(s)`);
    }

    if (messages.length > 0) {
      window.alert(messages.join(" • "));
    }
  }

  return (
    <AuthGuard>
      <main className="min-h-screen bg-[#f7f8fc] px-5 py-8 text-slate-900 sm:px-10">
        <div className="mx-auto max-w-6xl">

          <Link
            href="/"
            className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-indigo-600"
          >
            <ArrowLeft size={16} />
            Back to Dashboard
          </Link>

          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">
                Documents Library
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Manage and organize your learning materials.
              </p>
            </div>

            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700">
              <Upload size={17} />
              Select Documents

              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.txt,.rtf,.odt,.md,.ppt,.pptx,.odp,.xls,.xlsx,.csv,.tsv,.ods,.jpg,.jpeg,.png,.webp,.tiff,.mp3,.wav,.m4a,.aac,.mp4,.mov,.webm,.html,.json,.xml"
                className="hidden"
                onChange={(event) => {
                  void handleUpload(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
          </div>

          <div className="mb-6 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <Search size={18} className="text-slate-400" />

            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search your documents..."
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>

          <div className="mb-5 flex items-center justify-between">
            <h2 className="font-semibold">Your Documents</h2>

            <span className="text-xs text-slate-400">
              {filteredDocuments.length} files
            </span>
          </div>

          {filteredDocuments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
              <FolderOpen
                size={42}
                className="mx-auto mb-4 text-slate-300"
              />

              <h3 className="font-semibold text-slate-700">
                No documents found
              </h3>

              <p className="mt-2 text-sm text-slate-400">
                Select documents to see them in your library.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {filteredDocuments.map((doc) => {
                const Icon = getIcon(doc.name);

                return (
                  <div
                    key={doc.id}
                    className="flex items-center gap-4 border-b border-slate-100 px-5 py-4 last:border-0"
                  >
                    <div className="rounded-xl bg-indigo-50 p-3 text-indigo-600">
                      <Icon size={21} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {doc.name}
                      </p>

                      <p className="mt-1 text-xs text-slate-400">
                        {(doc.size / (1024 * 1024)).toFixed(2)} MB
                        {" · Selected locally"}
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        void removeDocument(doc.id).catch((error) => {
                          console.error("Document deletion error:", error);
                          window.alert("Could not remove document.");
                        });
                      }}
                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-500"
                      aria-label={`Remove ${doc.name}`}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <p className="mt-5 text-xs text-slate-400">
            Maximum file size: 100 MB per file. Files are currently selected
            locally and are not permanently uploaded.
          </p>

        </div>
      </main>
    </AuthGuard>
  );
}
