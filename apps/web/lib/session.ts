import "server-only";
import { cookies } from "next/headers";
import { adminAuth, db } from "@/lib/firebase/admin";

export async function getSession() {
  const cookieStore = cookies();
  const sessionCookie = cookieStore.get("session")?.value;
  if (!sessionCookie) return null;

  try {
    return await adminAuth.verifySessionCookie(sessionCookie, true);
  } catch {
    // cookie inválido/expirado
    return null;
  }
}

// Todo Server Action / API route que lê ou grava dado de tenant chama isto
// primeiro. Se tenantId vier null, a action deve recusar a operação —
// esse retorno null é a única linha de defesa que substitui o RLS.
export async function getTenantContext() {
  const session = await getSession();
  if (!session) return { uid: null, tenantId: null };

  const usuarioSnap = await db.collection("usuarios").doc(session.uid).get();
  if (!usuarioSnap.exists) return { uid: session.uid, tenantId: null };

  return { uid: session.uid, tenantId: usuarioSnap.data()?.tenantId as string | undefined ?? null };
}
