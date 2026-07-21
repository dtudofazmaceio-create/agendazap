import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

// Dentro do ambiente de Cloud Functions, initializeApp() sem argumentos
// usa as credenciais ambiente do próprio projeto — não precisa de
// service account explícita como no Next.js rodando fora do GCP.
if (!getApps().length) initializeApp();

export const db = getFirestore();
