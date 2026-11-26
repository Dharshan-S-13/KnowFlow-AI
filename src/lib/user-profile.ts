
import {
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
import type { User } from "firebase/auth";

export async function createUserProfile(user: User) {
  const userRef = doc(db, "users", user.uid);

  const userSnapshot = await getDoc(userRef);

  if (userSnapshot.exists()) {
    return userSnapshot.data();
  }

  const profile = {
    uid: user.uid,
    name: user.displayName || "KnowFlow User",
    email: user.email || "",
    photoURL: user.photoURL || "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(userRef, profile);

  return profile;
}
