"use server";

import { db } from "@/lib/firebase/admin";
import { getTenantContext } from "@/lib/session";

export async function obterRelatorioDoDia(data: string) {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return null;

  const [agendamentosSnap, servicosSnap, profissionaisSnap] = await Promise.all([
    db.collection("agendamentos").where("tenantId", "==", tenantId).where("diaKey", "==", data).get(),
    db.collection("servicos").where("tenantId", "==", tenantId).get(),
    db.collection("profissionais").where("tenantId", "==", tenantId).get(),
  ]);

  const servicosPorId = Object.fromEntries(servicosSnap.docs.map((d) => [d.id, d.data()]));
  const profissionaisPorId = Object.fromEntries(profissionaisSnap.docs.map((d) => [d.id, d.data()]));

  const agendamentos = agendamentosSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any));

  const porStatus: Record<string, number> = {};
  let faturamentoConfirmadoCentavos = 0;
  let faturamentoConcluidoCentavos = 0;
  const porProfissional: Record<string, { nome: string; quantidade: number }> = {};

  for (const a of agendamentos) {
    porStatus[a.status] = (porStatus[a.status] ?? 0) + 1;

    const precoCentavos = servicosPorId[a.servicoId]?.precoCentavos ?? 0;
    if (a.status === "confirmado") faturamentoConfirmadoCentavos += precoCentavos;
    if (a.status === "concluido") faturamentoConcluidoCentavos += precoCentavos;

    if (a.status !== "cancelado") {
      const nomeProfissional = profissionaisPorId[a.profissionalId]?.nome ?? "—";
      if (!porProfissional[a.profissionalId]) {
        porProfissional[a.profissionalId] = { nome: nomeProfissional, quantidade: 0 };
      }
      porProfissional[a.profissionalId].quantidade += 1;
    }
  }

  return {
    total: agendamentos.length,
    porStatus,
    faturamentoConfirmadoCentavos,
    faturamentoConcluidoCentavos,
    porProfissional: Object.values(porProfissional),
  };
}
