"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { getTenantContext } from "@/lib/session";

export async function obterTenant() {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return null;

  const snap = await db.collection("tenants").doc(tenantId).get();
  return { id: snap.id, ...snap.data() } as any;
}

export async function atualizarNumeroWhatsapp(formData: FormData) {
  const numero = String(formData.get("whatsapp_numero") ?? "").trim();
  if (!numero.startsWith("+")) {
    return { error: "Use o formato internacional, ex: +5582999999999." };
  }

  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada, faça login novamente." };

  // Garante que dois tenants não reivindiquem o mesmo número.
  const conflito = await db
    .collection("tenants")
    .where("whatsappNumero", "==", numero)
    .limit(1)
    .get();

  if (!conflito.empty && conflito.docs[0].id !== tenantId) {
    return { error: "Esse número já está em uso por outro estabelecimento." };
  }

  await db.collection("tenants").doc(tenantId).update({ whatsappNumero: numero });
  revalidatePath("/configuracoes");
  return { success: true };
}

export async function atualizarLembretes(formData: FormData) {
  const horasTexto = String(formData.get("lembretes_horas") ?? "").trim();
  const horas = horasTexto
    .split(",")
    .map((h) => Number(h.trim()))
    .filter((h) => !isNaN(h) && h > 0);

  if (horas.length === 0) return { error: "Informe ao menos um número de horas, ex: 24, 2" };

  // A function de lembretes olha só as próximas 25h (LOOKAHEAD_HORAS em
  // functions/src/lembretes/enviarLembretes.ts) — configurar algo acima
  // disso aqui simplesmente nunca vai disparar. Bloqueando no MVP em vez
  // de falhar silenciosamente.
  if (horas.some((h) => h > 24)) {
    return { error: "Por enquanto só é possível configurar lembretes de até 24h antes." };
  }

  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada, faça login novamente." };

  await db.collection("tenants").doc(tenantId).update({ lembretesHoras: horas });
  revalidatePath("/configuracoes");
  return { success: true };
}
