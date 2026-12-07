
"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import type { ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";

import {
  saveDocumentMetadata,
  subscribeToDocuments,
  deleteDocumentMetadata,
} from "@/lib/document-store";

import type { StoredDocument } from "@/lib/document-store";
import { resolveDocumentFile } from "./document-file";

export type DocumentFile = StoredDocument & {
  file: File | null;
  addedAt: Date;
};

type DocumentContextType = {
  documents: DocumentFile[];
  addDocuments: (files: File[]) => Promise<void>;
  getDocumentFile: (id: string | null) => File | null;
  removeDocument: (id: string) => Promise<void>;
  clearDocuments: () => Promise<void>;
};

const DocumentContext = createContext<DocumentContextType | undefined>(
  undefined
);

export function DocumentProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [documents, setDocuments] = useState<DocumentFile[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const localFilesById = useRef(new Map<string, File>());

  useEffect(() => {
    let unsubscribeDocuments: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeDocuments?.();
      localFilesById.current.clear();
      setDocuments([]);
      setUserId(user?.uid ?? null);

      if (!user) {
        return;
      }

      unsubscribeDocuments = subscribeToDocuments(
        user.uid,
        (savedDocuments) => {
          setDocuments(
            savedDocuments.map((saved) => {
              return {
                ...saved,
                file: resolveDocumentFile(localFilesById.current, saved.id),
                addedAt: saved.createdAt ?? new Date(),
              };
            }),
          );
        },
        (error) => {
          console.error("Could not load documents:", error);
        },
      );
    });

    return () => {
      unsubscribeAuth();
      unsubscribeDocuments?.();
    };
  }, []);

  async function addDocuments(files: File[]) {
    if (!userId) {
      throw new Error("Please log in before uploading documents.");
    }

    const savedDocuments = await Promise.all(
      files.map(async (file) => {
        const reference = await saveDocumentMetadata(userId, file);

        return {
          id: reference.id,
          name: file.name,
          size: file.size,
          type: file.type || "application/octet-stream",
          createdAt: new Date(),
          addedAt: new Date(),
          file,
          storageStatus: "local_only" as const,
        };
      }),
    );
    for (const document of savedDocuments) {
      localFilesById.current.set(document.id, document.file);
    }

    setDocuments((current) => {
      const existingIds = new Set(current.map((item) => item.id));

      return [
        ...savedDocuments.filter(
          (item) => !existingIds.has(item.id)
        ),
        ...current,
      ];
    });
  }

  async function removeDocument(id: string) {
    if (!userId) return;

    await deleteDocumentMetadata(userId, id);

    localFilesById.current.delete(id);
    setDocuments((current) =>
      current.filter((item) => item.id !== id),
    );
  }

  async function clearDocuments() {
    await Promise.all(
      documents.map((item) => removeDocument(item.id))
    );
  }

  return (
    <DocumentContext.Provider
      value={{
        documents,
        addDocuments,
        getDocumentFile: (id) => resolveDocumentFile(localFilesById.current, id),
        removeDocument,
        clearDocuments,
      }}
    >
      {children}
    </DocumentContext.Provider>
  );
}

export function useDocuments() {
  const context = useContext(DocumentContext);

  if (!context) {
    throw new Error(
      "useDocuments must be used inside DocumentProvider"
    );
  }

  return context;
}
