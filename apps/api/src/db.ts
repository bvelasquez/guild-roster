import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

if (!getApps().length) {
  initializeApp({
    projectId: "jacobroblox-3f9f0"
  });
}

export const db = getFirestore();
