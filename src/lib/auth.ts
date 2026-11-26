
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";

import { auth } from "@/lib/firebase";
import { createUserProfile } from "@/lib/user-profile";

const googleProvider = new GoogleAuthProvider();

export async function signUpWithEmail(
  name: string,
  email: string,
  password: string
) {
  const credential = await createUserWithEmailAndPassword(
    auth,
    email,
    password
  );

  await updateProfile(credential.user, {
    displayName: name,
  });

  await createUserProfile(credential.user);

  return credential.user;
}

export async function signInWithEmail(
  email: string,
  password: string
) {
  const credential = await signInWithEmailAndPassword(
    auth,
    email,
    password
  );

  await createUserProfile(credential.user);

  return credential.user;
}

export async function signInWithGoogle() {
  const credential = await signInWithPopup(auth, googleProvider);

  await createUserProfile(credential.user);

  return credential.user;
}

export async function logOut() {
  await signOut(auth);
}
