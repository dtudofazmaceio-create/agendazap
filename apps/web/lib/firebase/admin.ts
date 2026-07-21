import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

// ATENÇÃO — fronteira de confiança do sistema: este módulo é o ÚNICO ponto
// que fala com o Firestore. Nenhum componente client, nenhuma chamada do
// browser toca o Firestore diretamente (as regras de segurança negam tudo
// vindo do client SDK). Toda checagem de tenant_id acontece aqui dentro,
// em código de aplicação — diferente do Postgres RLS que tínhamos antes,
// isso não é uma garantia de banco, é uma garantia de disciplina de código.
// Ver lib/session.ts para o helper que resolve o tenant do usuário logado
// antes de qualquer leitura/escrita.

function getAdminApp(): App {
  if (getApps().length) return getApps()[0];

  return initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      // Em .env a chave vem com \n escapado; precisa converter de volta.
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

export const adminApp = getAdminApp();
export const db = getFirestore(adminApp);
export const adminAuth = getAuth(adminApp);
