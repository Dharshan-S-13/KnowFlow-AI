
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "@/lib/firebase";

export type StoredDocument = {
  id: string;
  name: string;
  size: number;
  type: string;
  createdAt: Date | null;
  storageStatus: "local_only";
};

export function subscribeToDocuments(
  userId: string,
  onUpdate: (documents: StoredDocument[]) => void,
  onError?: (error: Error) => void
) {
  const documentsRef = collection(
    db,
    "users",
    userId,
    "documents"
  );

  const documentsQuery = query(
    documentsRef,
    orderBy("createdAt", "desc")
  );

  return onSnapshot(
    documentsQuery,
    (snapshot) => {
      const documents = snapshot.docs.map((item) => {
        const data = item.data();

        return {
          id: item.id,
          name: data.name,
          size: data.size,
          type: data.type,
          createdAt: data.createdAt?.toDate() ?? null,
          storageStatus: "local_only" as const,
        };
      });

      onUpdate(documents);
    },
    (error) => {
      console.error("Firestore document loading error:", error);
      onError?.(error);
    }
  );
}

export async function saveDocumentMetadata(
  userId: string,
  file: File
) {
  const documentsRef = collection(
    db,
    "users",
    userId,
    "documents"
  );

  return addDoc(documentsRef, {
    name: file.name,
    size: file.size,
    type: file.type || "application/octet-stream",
    createdAt: serverTimestamp(),
    storageStatus: "local_only",
  });
}

export async function deleteDocumentMetadata(
  userId: string,
  documentId: string
) {
  const documentRef = doc(
    db,
    "users",
    userId,
    "documents",
    documentId
  );

  await deleteDoc(documentRef);
}
