"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { getTenantContext } from "@/lib/session";
import { FieldValue } from "firebase-admin/firestore";

export async function listarServicos() {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return [];

  const snap = await db.collection("servicos").where("tenantId", "==", tenantId).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as any))
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

export async function criarServico(formData: FormData) {
  const nome = String(formData.get("nome") ?? "").trim();
  const duracaoMinutos = Number(formData.get("duracao_minutos"));
  const precoReais = Number(formData.get("preco_reais"));

  if (!nome) return { error: "Informe o nome do serviço." };
  if (!duracaoMinutos || duracaoMinutos <= 0) return { error: "Duração inválida." };
  if (isNaN(precoReais) || precoReais < 0) return { error: "Preço inválido." };

  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada, faça login novamente." };

  await db.collection("servicos").add({
    tenantId,
    nome,
    duracaoMinutos,
    precoCentavos: Math.round(precoReais * 100),
    ativo: true,
    criadoEm: FieldValue.serverTimestamp(),
  });

  revalidatePath("/servicos");
  return { success: true };
}
