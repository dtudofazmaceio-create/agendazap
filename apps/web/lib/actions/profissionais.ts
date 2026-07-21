"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { getTenantContext } from "@/lib/session";
import { FieldValue } from "firebase-admin/firestore";

export async function listarProfissionais() {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return [];

  const snap = await db.collection("profissionais").where("tenantId", "==", tenantId).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as any))
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

export async function criarProfissional(formData: FormData) {
  const nome = String(formData.get("nome") ?? "").trim();
  if (!nome) return { error: "Informe o nome do profissional." };

  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada, faça login novamente." };

  await db.collection("profissionais").add({
    tenantId,
    nome,
    ativo: true,
    // Segunda a sábado, 9h-18h — editável depois numa tela dedicada, que
    // ainda não construímos. Usado por verificar_disponibilidade() na IA.
    horariosPadrao: {
      seg: [["09:00", "18:00"]],
      ter: [["09:00", "18:00"]],
      qua: [["09:00", "18:00"]],
      qui: [["09:00", "18:00"]],
      sex: [["09:00", "18:00"]],
      sab: [["09:00", "13:00"]],
      dom: [],
    },
    criadoEm: FieldValue.serverTimestamp(),
  });

  revalidatePath("/profissionais");
  return { success: true };
}
