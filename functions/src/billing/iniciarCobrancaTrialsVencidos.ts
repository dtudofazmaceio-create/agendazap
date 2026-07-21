import { onSchedule } from "firebase-functions/v2/scheduler";
import { db } from "../lib/firestore";
import { Timestamp, FieldValue } from "firebase-admin/firestore";
import { criarAssinaturaAsaas, criarClienteAsaas } from "./asaas";

const VALOR_PLANO_REAIS = Number(process.env.PLANO_VALOR_REAIS ?? 99);

export const iniciarCobrancaTrialsVencidos = onSchedule(
  { schedule: "every day 06:00", region: "southamerica-east1", timeZone: "America/Sao_Paulo" },
  async () => {
    const agora = Timestamp.now();

    const snap = await db
      .collection("assinaturas")
      .where("status", "==", "trial")
      .where("trialTerminaEm", "<=", agora)
      .get();

    for (const doc of snap.docs) {
      const assinatura = doc.data();

      // gatewaySubscriptionId já existe: já iniciamos a cobrança antes,
      // não faz nada de novo (evita criar assinatura duplicada no Asaas
      // se esta function rodar mais de uma vez sobre o mesmo trial vencido).
      if (assinatura.gatewaySubscriptionId) continue;

      try {
        let customerId = assinatura.gatewayCustomerId as string | null;

        if (!customerId) {
          // Onboarding pode ter falhado ao criar o customer no Asaas —
          // tenta de novo agora, como último recurso antes de cobrar.
          const tenantSnap = await db.collection("tenants").doc(assinatura.tenantId).get();
          const usuarioSnap = await db
            .collection("usuarios")
            .where("tenantId", "==", assinatura.tenantId)
            .limit(1)
            .get();

          const nomeEstabelecimento = tenantSnap.data()?.nomeEstabelecimento ?? "Estabelecimento";
          const email = usuarioSnap.docs[0]?.data()?.email;
          if (!email) throw new Error("Sem e-mail de contato para criar customer no Asaas.");

          const customer = await criarClienteAsaas({ nome: nomeEstabelecimento, email });
          customerId = customer.id;
        }

        const assinaturaAsaas = await criarAssinaturaAsaas({
          customerId: customerId!,
          valorReais: VALOR_PLANO_REAIS,
          descricao: "Assinatura AgendaZap",
        });

        await doc.ref.update({
          gatewayCustomerId: customerId,
          gatewaySubscriptionId: assinaturaAsaas.id,
          proximaCobrancaEm: FieldValue.serverTimestamp(),
        });

        // Status continua 'trial' até o webhook do Asaas confirmar o
        // pagamento (vira 'ativa'/'ativo') ou reportar atraso (vira
        // 'inadimplente') — ver app/api/asaas/webhook/route.ts. O
        // Asaas já tem sua própria tolerância antes de marcar atraso,
        // então não duplicamos essa lógica de carência aqui.
      } catch (err) {
        console.error(`Falha ao iniciar cobrança do tenant ${assinatura.tenantId}:`, err);
      }
    }
  }
);
