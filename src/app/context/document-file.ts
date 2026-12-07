export function resolveDocumentFile(
  filesById: ReadonlyMap<string, File>,
  documentId: string | null,
): File | null {
  if (!documentId) {
    return null;
  }

  return filesById.get(documentId) ?? null;
}
