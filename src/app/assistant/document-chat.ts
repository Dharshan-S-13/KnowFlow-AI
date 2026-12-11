import type { DocumentFile } from "../context/DocumentContext";

export const MAX_ASSISTANT_PDF_SIZE_BYTES = 100 * 1024 * 1024;
export const MAX_ASSISTANT_PDF_FILES = 10;

export type SelectedAssistantDocument = {
  document: DocumentFile;
  file: File | null;
};

export type AssistantPdfAttachment = {
  documentId: string | null;
  file: File;
};

export function toggleDocumentSelection(
  selectedIds: string[],
  documentId: string,
): string[] {
  return selectedIds.includes(documentId)
    ? selectedIds.filter((id) => id !== documentId)
    : [...selectedIds, documentId];
}

export function resolveAssistantDocuments(
  documents: DocumentFile[],
  selectedIds: string[],
  getDocumentFile: (id: string | null) => File | null,
): SelectedAssistantDocument[] {
  return selectedIds.flatMap((id) => {
    const document = documents.find((item) => item.id === id);
    if (
      !document ||
      (!document.name.toLowerCase().endsWith(".pdf") &&
        document.type.toLowerCase() !== "application/pdf")
    ) {
      return [];
    }

    return [{ document, file: getDocumentFile(document.id) }];
  });
}

export function validateAssistantPdf(file: File): string | null {
  if (
    file.type !== "application/pdf" &&
    !file.name.toLowerCase().endsWith(".pdf")
  ) {
    return "Only PDF files can be attached.";
  }
  if (file.size > MAX_ASSISTANT_PDF_SIZE_BYTES) {
    return "PDF files must be 100 MB or smaller.";
  }
  return null;
}

export function createDocumentChatFormData(
  message: string,
  history: { role: string; content: string }[],
  attachments: AssistantPdfAttachment[],
): FormData {
  const formData = new FormData();
  formData.append("message", message);
  formData.append("history", JSON.stringify(history));
  formData.append(
    "document_ids",
    JSON.stringify(attachments.map((attachment) => attachment.documentId)),
  );
  for (const attachment of attachments) {
    formData.append("files", attachment.file, attachment.file.name);
  }
  return formData;
}

export type AssistantSourceCitation = {
  document_id: string | null;
  filename: string;
  pages: number[];
};

export function isAssistantSourceCitation(
  value: unknown,
): value is AssistantSourceCitation {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const source = value as Record<string, unknown>;
  return (
    (source.document_id === null || typeof source.document_id === "string") &&
    typeof source.filename === "string" &&
    Array.isArray(source.pages) &&
    source.pages.every(
      (page) => Number.isInteger(page) && typeof page === "number" && page > 0,
    )
  );
}
