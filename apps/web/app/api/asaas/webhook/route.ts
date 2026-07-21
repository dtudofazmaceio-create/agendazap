import { NextResponse } from "next/server";
import { db } from "@/lib/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";

// Asaas não assina o payload como o Twilio faz — a prática recomendada é
// configurar um "Token de autenticação" no cadastro do webhook (painel do
// Asaas), que ele reenvia no header abaixo. Sem token configurado, qualquer
// um poderia forjar POSTs fingindo confirmar pagamento — não pular esta
// checagem.
function validarToken(request: Request) {
  const token = request.headers.get("asaas-access-token");
  return token && token === process.env.ASAAS_WEBHOOK_TOKEN;
}

export async function POST(request: Request) {
  if (!validarToken(request)) {
    return new NextResponse("Token inválido.", { status: 403 });
  }

  const body = await request.json();
  const evento = body.event as string;
  const payment = body.payment;

  if (!payment?.subscription) {
    if (payment?.externalReference?.startsWith("pacote:")) {
      return tratarPagamentoDePacote(evento, payment);
    }
    // Nenhum outro tipo de cobrança avulsa existe ainda (sinal, por
    // exemplo, ficou deliberadamente fora desta fatia — ver conversa).
    return NextResponse.json({ ok: true });
  }

  const assinaturaSnap = await db
    .collection("assinaturas")
    .where("gatewaySubscriptionId", "==", payment.subscription)
    .limit(1)
    .get();

  if (assinaturaSnap.empty) {
    console.warn(`Webhook Asaas: nenhuma assinatura encontrada para subscription ${payment.subscription}`);
    return NextResponse.json({ ok: true });
  }

  const assinaturaDoc = assinaturaSnap.docs[0];
  const tenantId = assinaturaDoc.data().tenantId;

  await db.collection("pagamentos").add({
    tenantId,
    tipo: "assinatura_saas",
    referenciaId: assinaturaDoc.id,
    clienteId: null,
    valorCentavos: Math.round((payment.value ?? 0) * 100),
    status: mapearStatus(evento),
    metodo: mapearMetodo(payment.billingType),
    gatewayChargeId: payment.id,
    invoiceUrl: payment.invoiceUrl ?? null,
    pagoEm: evento === "PAYMENT_RECEIVED" || evento === "PAYMENT_CONFIRMED" ? FieldValue.serverTimestamp() : null,
    criadoEm: FieldValue.serverTimestamp(),
  });

  if (evento === "PAYMENT_RECEIVED" || evento === "PAYMENT_CONFIRMED") {
    await assinaturaDoc.ref.update({ status: "ativa" });
    await db.collection("tenants").doc(tenantId).update({ status: "ativo" });
  } else if (evento === "PAYMENT_OVERDUE") {
    await assinaturaDoc.ref.update({ status: "inadimplente" });
    await db.collection("tenants").doc(tenantId).update({ status: "inadimplente" });
  }
  // Outros eventos (PAYMENT_CREATED, PAYMENT_UPDATED, PAYMENT_DELETED, etc.)
  // só geram o registro em `pagamentos` acima, sem mudar o status do tenant.

  return NextResponse.json({ ok: true });
}

function mapearStatus(evento: string) {
  if (evento === "PAYMENT_RECEIVED" || evento === "PAYMENT_CONFIRMED") return "pago";
  if (evento === "PAYMENT_OVERDUE") return "falhou";
  return "pendente";
}

function mapearMetodo(billingType: string) {
  if (billingType === "PIX") return "pix";
  if (billingType === "CREDIT_CARD") return "cartao";
  if (billingType === "BOLETO") return "boleto";
  return null;
}

async function tratarPagamentoDePacote(evento: string, payment: any) {
  const [, tenantId, clienteId, pacoteId] = String(payment.externalReference).split(":");
  if (!tenantId || !clienteId || !pacoteId) return NextResponse.json({ ok: true });

  await db.collection("pagamentos").add({
    tenantId,
    tipo: "pacote",
    referenciaId: pacoteId,
    clienteId,
    valorCentavos: Math.round((payment.value ?? 0) * 100),
    status: mapearStatus(evento),
    metodo: mapearMetodo(payment.billingType),
    gatewayChargeId: payment.id,
    invoiceUrl: payment.invoiceUrl ?? null,
    pagoEm: evento === "PAYMENT_RECEIVED" || evento === "PAYMENT_CONFIRMED" ? FieldValue.serverTimestamp() : null,
    criadoEm: FieldValue.serverTimestamp(),
  });

  if (evento === "PAYMENT_RECEIVED" || evento === "PAYMENT_CONFIRMED") {
    // Ativar créditos é feito aqui (Next.js), não na Cloud Function que
    // iniciou a cobrança — os dois pacotes de código não compartilham
    // módulos (mesma dívida técnica documentada em várias fatias
    // anteriores), então esta é uma segunda implementação da mesma ideia
    // de "criar pacotesClientes a partir da definição do pacote".
    const pacoteSnap = await db.collection("pacotes").doc(pacoteId).get();
    if (pacoteSnap.exists) {
      const pacote = pacoteSnap.data()!;

      await db.collection("pacotesClientes").add({
        tenantId,
        pacoteId,
        clienteId,
        creditosTotais: pacote.quantidadeSessoes,
        creditosUsados: 0,
        expiraEm: pacote.validadeDias
          ? new Date(Date.now() + pacote.validadeDias * 24 * 60 * 60 * 1000)
          : null,
        origem: "whatsapp_ia",
        criadoEm: FieldValue.serverTimestamp(),
      });
    }
  }

  return NextResponse.json({ ok: true });
}
