// Ver nota de dívida técnica em functions/src/whatsapp/twilio.ts — este
// arquivo duplica apps/web/lib/asaas/client.ts pelo mesmo motivo (Next.js
// e Cloud Functions são pacotes Node separados neste monorepo).
const BASE_URL = process.env.ASAAS_API_URL ?? "https://sandbox.asaas.com/api/v3";

async function asaasFetch(caminho: string, init?: RequestInit) {
  const res = await fetch(`${BASE_URL}${caminho}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      access_token: process.env.ASAAS_API_KEY!,
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const detalhe = await res.text();
    throw new Error(`Asaas ${caminho} falhou: ${res.status} ${detalhe}`);
  }

  return res.json();
}

export async function criarClienteAsaas(params: { nome: string; email: string }) {
  return asaasFetch("/customers", {
    method: "POST",
    body: JSON.stringify({ name: params.nome, email: params.email }),
  });
}

export async function criarCobrancaAvulsa(params: {
  customerId: string;
  valorReais: number;
  descricao: string;
  externalReference: string;
}) {
  const hoje = new Date().toISOString().slice(0, 10);
  return asaasFetch("/payments", {
    method: "POST",
    body: JSON.stringify({
      customer: params.customerId,
      billingType: "UNDEFINED",
      value: params.valorReais,
      dueDate: hoje,
      description: params.descricao,
      externalReference: params.externalReference,
    }),
  });
}
// fatura gerada — decisão deliberada do MVP para não precisar construir um
// formulário de tokenização de cartão agora. A desvantagem é que a cobrança
// não é 100% "empurrada" sem ação nenhuma do dono do estabelecimento: ele
// recebe o link da fatura e precisa efetivamente pagar, todo ciclo. Cartão
// salvo com cobrança automática de verdade fica como melhoria futura.
// billingType "UNDEFINED" deixa o Asaas oferecer Pix, boleto ou cartão na
// fatura gerada — decisão deliberada do MVP para não precisar construir um
// formulário de tokenização de cartão agora. A desvantagem é que a cobrança
// não é 100% "empurrada" sem ação nenhuma da pessoa: ela recebe o link da
// fatura e precisa efetivamente pagar. Cartão salvo com débito automático
// de verdade fica como melhoria futura — vale tanto pra assinatura SaaS
// quanto pra estas cobranças avulsas de pacote.
export async function criarAssinaturaAsaas(params: {
  customerId: string;
  valorReais: number;
  descricao: string;
}) {
  const hoje = new Date().toISOString().slice(0, 10);
  return asaasFetch("/subscriptions", {
    method: "POST",
    body: JSON.stringify({
      customer: params.customerId,
      billingType: "UNDEFINED",
      value: params.valorReais,
      nextDueDate: hoje,
      cycle: "MONTHLY",
      description: params.descricao,
    }),
  });
}
