import { NextResponse } from "next/server";
import { db } from "@/lib/firebase/admin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { criarClienteAsaas } from "@/lib/asaas/client";

function slugify(nome: string) {
  return nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function POST(request: Request) {
  const { uid, nomeEstabelecimento, nome, email } = await request.json();

  if (!uid || !nomeEstabelecimento || !nome || !email) {
    return NextResponse.json({ error: "Dados incompletos." }, { status: 400 });
  }

  // Evita reprocessar onboarding se o usuário já tiver tenant.
  const usuarioExistente = await db.collection("usuarios").doc(uid).get();
  if (usuarioExistente.exists) {
    return NextResponse.json({ tenantId: usuarioExistente.data()?.tenantId });
  }

  const base = slugify(nomeEstabelecimento) || "estabelecimento";
  let slug = base;
  for (let i = 0; i < 5; i++) {
    const existente = await db.collection("tenants").where("slug", "==", slug).limit(1).get();
    if (existente.empty) break;
    slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const tenantRef = db.collection("tenants").doc();
  const trialDias = Number(process.env.TRIAL_DIAS ?? 14);
  const trialTerminaEm = Timestamp.fromMillis(Date.now() + trialDias * 24 * 60 * 60 * 1000);

  // Cria o customer no Asaas já no onboarding, mas SEM criar cobrança
  // nenhuma agora — é só o cadastro que vai ser reusado quando o trial
  // vencer (ver functions/src/billing/iniciarCobrancaTrialsVencidos.ts).
  // Se o Asaas falhar aqui, deixamos o tenant seguir mesmo assim (o
  // customer pode ser criado depois, na hora de cobrar) — não travar o
  // cadastro do estabelecimento por causa do gateway de pagamento estar fora.
  let asaasCustomerId: string | null = null;
  try {
    const customer = await criarClienteAsaas({ nome: nomeEstabelecimento, email });
    asaasCustomerId = customer.id;
  } catch (err) {
    console.error("Falha ao criar customer no Asaas durante onboarding:", err);
  }

  // Sem transação multi-documento cross-collection travando tudo: como os
  // três writes não têm leitura condicional entre si (slug já foi checado
  // acima), um batch atômico é suficiente e mais simples que uma transaction.
  const batch = db.batch();

  batch.set(tenantRef, {
    nomeEstabelecimento,
    slug,
    timezone: "America/Sao_Paulo",
    status: "trial",
    lembretesHoras: [24, 2], // horas antes do horário para lembrar o cliente; editável em /configuracoes
    criadoEm: FieldValue.serverTimestamp(),
  });

  batch.set(db.collection("usuarios").doc(uid), {
    tenantId: tenantRef.id,
    nome,
    email,
    papel: "dono",
    criadoEm: FieldValue.serverTimestamp(),
  });

  batch.set(db.collection("assinaturas").doc(tenantRef.id), {
    tenantId: tenantRef.id,
    plano: "padrao",
    status: "trial",
    trialTerminaEm,
    gatewayCustomerId: asaasCustomerId,
    gatewaySubscriptionId: null,
    criadoEm: FieldValue.serverTimestamp(),
  });

  await batch.commit();

  return NextResponse.json({ tenantId: tenantRef.id, slug });
}
