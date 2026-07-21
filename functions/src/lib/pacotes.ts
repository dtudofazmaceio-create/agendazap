import { db } from "../lib/firestore";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { criarClienteAsaas, criarCobrancaAvulsa } from "../billing/asaas";

export async function listarPacotesAtivos(tenantId: string) {
  const snap = await db.collection("pacotes").where("tenantId", "==", tenantId).where("ativo", "==", true).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as any));
}

// externalReference é como o webhook do Asaas (rodando no Next.js) sabe o
// que fazer quando o pagamento cai — é a "cola" entre os dois sistemas,
// já que a cobrança avulsa não tem subscription pra amarrar.
function referenciaDeCompraDePacote(tenantId: string, clienteId: string, pacoteId: string) {
  return `pacote:${tenantId}:${clienteId}:${pacoteId}`;
}

export async function iniciarCompraPacote(tenantId: string, clienteId: string, pacoteId: string) {
  const [clienteSnap, pacoteSnap] = await Promise.all([
    db.collection("clientes").doc(clienteId).get(),
    db.collection("pacotes").doc(pacoteId).get(),
  ]);

  if (!pacoteSnap.exists || pacoteSnap.data()?.tenantId !== tenantId) {
    return { error: "Pacote não encontrado." };
  }
  const pacote = pacoteSnap.data()!;
  const cliente = clienteSnap.data()!;

  let asaasCustomerId = cliente.asaasCustomerId as string | undefined;
  if (!asaasCustomerId) {
    const customer = await criarClienteAsaas({
      nome: cliente.nome || cliente.telefoneWhatsapp,
      email: `cliente-${clienteId}@sememail.agendazap.com`, // Asaas exige e-mail; clientes finais raramente informam um pelo WhatsApp
    });
    asaasCustomerId = customer.id;
    await db.collection("clientes").doc(clienteId).update({ asaasCustomerId });
  }

  const cobranca = await criarCobrancaAvulsa({
    customerId: asaasCustomerId,
    valorReais: pacote.precoCentavos / 100,
    descricao: `Pacote ${pacote.nome}`,
    externalReference: referenciaDeCompraDePacote(tenantId, clienteId, pacoteId),
  });

  return { invoiceUrl: cobranca.invoiceUrl as string };
}

// Chamado pelo webhook do Asaas (Next.js) quando a cobrança avulsa de um
// pacote é confirmada — ativa os créditos do cliente.
export async function ativarPacoteComprado(tenantId: string, clienteId: string, pacoteId: string) {
  const pacoteSnap = await db.collection("pacotes").doc(pacoteId).get();
  if (!pacoteSnap.exists) return;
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
    origem: "whatsapp_ia",
    criadoEm: FieldValue.serverTimestamp(),
  });
}
