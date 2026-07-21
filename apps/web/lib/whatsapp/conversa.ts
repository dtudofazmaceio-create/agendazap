import "server-only";
import { db } from "@/lib/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";

export async function encontrarTenantPorNumeroWhatsapp(numeroWhatsapp: string) {
  const snap = await db
    .collection("tenants")
    .where("whatsappNumero", "==", numeroWhatsapp)
    .limit(1)
    .get();

  if (snap.empty) return null;
  return { id: snap.docs[0].id, ...snap.docs[0].data() } as any;
}

export async function encontrarOuCriarCliente(tenantId: string, telefoneWhatsapp: string) {
  const snap = await db
    .collection("clientes")
    .where("tenantId", "==", tenantId)
    .where("telefoneWhatsapp", "==", telefoneWhatsapp)
    .limit(1)
    .get();

  if (!snap.empty) return { id: snap.docs[0].id, ...snap.docs[0].data() } as any;

  const ref = await db.collection("clientes").add({
    tenantId,
    nome: null,
    telefoneWhatsapp,
    // LGPD: consentimento ainda não coletado — a IA precisa pedir isso
    // antes de agendar em nome do cliente. Ver nota em processarMensagem.
    consentimentoIaEm: null,
    criadoEm: FieldValue.serverTimestamp(),
  });

  const snapNovo = await ref.get();
  return { id: ref.id, ...snapNovo.data() } as any;
}

export async function encontrarOuCriarConversaAtiva(tenantId: string, clienteId: string) {
  const snap = await db
    .collection("conversas")
    .where("tenantId", "==", tenantId)
    .where("clienteId", "==", clienteId)
    .where("status", "in", ["ia", "aguardando_humano"])
    .limit(1)
    .get();

  if (!snap.empty) return { id: snap.docs[0].id, ...snap.docs[0].data() } as any;

  const ref = await db.collection("conversas").add({
    tenantId,
    clienteId,
    status: "ia",
    tentativasFalhas: 0,
    contexto: {},
    criadoEm: FieldValue.serverTimestamp(),
    atualizadoEm: FieldValue.serverTimestamp(),
  });

  const snapNovo = await ref.get();
  return { id: ref.id, ...snapNovo.data() } as any;
}

export async function registrarMensagem(
  tenantId: string,
  conversaId: string,
  direcao: "recebida" | "enviada",
  conteudo: string,
  whatsappMessageId?: string
) {
  await db.collection("mensagens").add({
    tenantId,
    conversaId,
    direcao,
    conteudo,
    whatsappMessageId: whatsappMessageId ?? null,
    criadoEm: FieldValue.serverTimestamp(),
  });

  await db.collection("conversas").doc(conversaId).update({
    atualizadoEm: FieldValue.serverTimestamp(),
  });
}
