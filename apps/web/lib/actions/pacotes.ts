"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { getTenantContext } from "@/lib/session";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

export async function listarPacotes() {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return [];

  const snap = await db.collection("pacotes").where("tenantId", "==", tenantId).where("ativo", "==", true).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as any));
}

export async function criarPacote(formData: FormData) {
  const nome = String(formData.get("nome") ?? "").trim();
  const servicoId = String(formData.get("servico_id") ?? "") || null;
  const quantidadeSessoes = Number(formData.get("quantidade_sessoes"));
  const precoReais = Number(formData.get("preco_reais"));
  const validadeDias = Number(formData.get("validade_dias")) || null;

  if (!nome) return { error: "Informe o nome do pacote." };
  if (!quantidadeSessoes || quantidadeSessoes <= 0) return { error: "Quantidade de sessões inválida." };
  if (isNaN(precoReais) || precoReais < 0) return { error: "Preço inválido." };

  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada, faça login novamente." };

  await db.collection("pacotes").add({
    tenantId,
    nome,
    servicoId,
    quantidadeSessoes,
    precoCentavos: Math.round(precoReais * 100),
    validadeDias,
    ativo: true,
    criadoEm: FieldValue.serverTimestamp(),
  });

  revalidatePath("/pacotes");
  return { success: true };
}

export async function listarPacotesClientesDoTenant() {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return [];

  const snap = await db.collection("pacotesClientes").where("tenantId", "==", tenantId).get();

  const [clientesSnap, pacotesSnap] = await Promise.all([
    db.collection("clientes").where("tenantId", "==", tenantId).get(),
    db.collection("pacotes").where("tenantId", "==", tenantId).get(),
  ]);
  const clientesPorId = Object.fromEntries(clientesSnap.docs.map((d) => [d.id, d.data()]));
  const pacotesPorId = Object.fromEntries(pacotesSnap.docs.map((d) => [d.id, d.data()]));

  return snap.docs.map((d) => {
    const dados = d.data();
    return {
      id: d.id,
      ...dados,
      expiraEm: dados.expiraEm ? (dados.expiraEm as Timestamp).toDate().toISOString() : null,
      clienteNome: clientesPorId[dados.clienteId]?.nome ?? clientesPorId[dados.clienteId]?.telefoneWhatsapp,
      pacoteNome: pacotesPorId[dados.pacoteId]?.nome,
    };
  });
}

// Venda presencial: o cliente pagou na hora (dinheiro, maquininha própria
// do estabelecimento, Pix manual) — não passa pelo Asaas. Diferente da
// compra pela IA no WhatsApp, que gera cobrança de verdade (ver
// functions/src/lib/pacotes.ts).
export async function venderPacotePresencial(formData: FormData) {
  const clienteId = String(formData.get("cliente_id") ?? "");
  const pacoteId = String(formData.get("pacote_id") ?? "");

  if (!clienteId || !pacoteId) return { error: "Selecione cliente e pacote." };

  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada, faça login novamente." };

  const pacoteSnap = await db.collection("pacotes").doc(pacoteId).get();
  if (!pacoteSnap.exists || pacoteSnap.data()?.tenantId !== tenantId) {
    return { error: "Pacote não encontrado." };
  }
  const pacote = pacoteSnap.data()!;

  const expiraEm = pacote.validadeDias
    ? Timestamp.fromMillis(Date.now() + pacote.validadeDias * 24 * 60 * 60 * 1000)
    : null;

  await db.collection("pacotesClientes").add({
    tenantId,
    pacoteId,
    clienteId,
    creditosTotais: pacote.quantidadeSessoes,
    creditosUsados: 0,
    expiraEm,
    origem: "presencial",
    criadoEm: FieldValue.serverTimestamp(),
  });

  revalidatePath("/pacotes");
  return { success: true };
}
