"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { getTenantContext } from "@/lib/session";
import { FieldValue } from "firebase-admin/firestore";

export async function listarClientes() {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return [];

  const snap = await db.collection("clientes").where("tenantId", "==", tenantId).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as any))
    .sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? ""));
}

function normalizarTelefone(input: string) {
  const digitos = input.replace(/\D/g, "");
  if (digitos.startsWith("55")) return `+${digitos}`;
  return `+55${digitos}`;
}

export async function criarCliente(formData: FormData) {
  const nome = String(formData.get("nome") ?? "").trim();
  const telefoneInput = String(formData.get("telefone") ?? "").trim();

  if (!telefoneInput) return { error: "Informe o telefone do WhatsApp do cliente." };

  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada, faça login novamente." };

  const telefoneWhatsapp = normalizarTelefone(telefoneInput);

  // Sem constraint UNIQUE do Postgres: checagem de duplicidade feita aqui,
  // com a mesma ressalva de sempre — é invariante de aplicação, não de banco.
  const existente = await db
    .collection("clientes")
    .where("tenantId", "==", tenantId)
    .where("telefoneWhatsapp", "==", telefoneWhatsapp)
    .limit(1)
    .get();

  if (!existente.empty) return { error: "Já existe um cliente com esse telefone." };

  await db.collection("clientes").add({
    tenantId,
    nome: nome || null,
    telefoneWhatsapp,
    criadoEm: FieldValue.serverTimestamp(),
  });

  revalidatePath("/clientes");
  return { success: true };
}
