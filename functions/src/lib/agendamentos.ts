import { db } from "./firestore";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

// Mesma lógica de apps/web/lib/actions/agendamentos.ts (ver nota de dívida
// técnica em whatsapp/twilio.ts sobre duplicação entre os dois pacotes) —
// a garantia de não-overbooking é idêntica nos dois caminhos de escrita
// (painel humano e IA), porque as duas implementações fazem a mesma
// checagem de sobreposição dentro de uma transação do Firestore.
export async function criarAgendamentoViaIA(params: {
  tenantId: string;
  profissionalId: string;
  clienteId: string;
  servicoId: string;
  data: string;
  hora: string;
}) {
  const { tenantId, profissionalId, clienteId, servicoId, data, hora } = params;

  const servicoSnap = await db.collection("servicos").doc(servicoId).get();
  if (!servicoSnap.exists || servicoSnap.data()?.tenantId !== tenantId) {
    return { error: "Serviço não encontrado." as const };
  }
  const duracaoMinutos = servicoSnap.data()!.duracaoMinutos as number;

  const inicioDate = new Date(`${data}T${hora}:00`);
  const fimDate = new Date(inicioDate.getTime() + duracaoMinutos * 60_000);
  const inicio = Timestamp.fromDate(inicioDate);
  const fim = Timestamp.fromDate(fimDate);

  try {
    let agendamentoId = "";

    await db.runTransaction(async (tx) => {
      const candidatosQuery = db
        .collection("agendamentos")
        .where("tenantId", "==", tenantId)
        .where("profissionalId", "==", profissionalId)
        .where("diaKey", "==", data)
        .where("status", "in", ["pendente", "confirmado"]);

      const candidatosSnap = await tx.get(candidatosQuery);

      const conflita = candidatosSnap.docs.some((doc) => {
        const d = doc.data();
        const existInicio = (d.inicio as Timestamp).toMillis();
        const existFim = (d.fim as Timestamp).toMillis();
        return inicio.toMillis() < existFim && fim.toMillis() > existInicio;
      });

      if (conflita) throw new Error("CONFLITO_HORARIO");

      const ref = db.collection("agendamentos").doc();
      agendamentoId = ref.id;
      tx.set(ref, {
        tenantId,
        profissionalId,
        clienteId,
        servicoId,
        diaKey: data,
        inicio,
        fim,
        status: "confirmado",
        origem: "whatsapp_ia",
        lembretesEnviados: [],
        criadoEm: FieldValue.serverTimestamp(),
      });
    });

    return { agendamentoId };
  } catch (err: any) {
    if (err?.message === "CONFLITO_HORARIO") {
      return { error: "Esse horário acabou de ficar indisponível. Escolha outro." as const };
    }
    return { error: "Erro ao criar o agendamento." as const };
  }
}

export async function cancelarAgendamentoViaIA(tenantId: string, clienteId: string, agendamentoId: string) {
  const ref = db.collection("agendamentos").doc(agendamentoId);
  const snap = await ref.get();

  if (!snap.exists || snap.data()?.tenantId !== tenantId || snap.data()?.clienteId !== clienteId) {
    return { error: "Agendamento não encontrado." as const };
  }

  await ref.update({ status: "cancelado" });
  return { ok: true as const };
}

export async function listarAgendamentosFuturosDoCliente(tenantId: string, clienteId: string) {
  const agora = Timestamp.now();
  const snap = await db
    .collection("agendamentos")
    .where("tenantId", "==", tenantId)
    .where("clienteId", "==", clienteId)
    .where("status", "==", "confirmado")
    .get();

  const [servicosSnap, profissionaisSnap] = await Promise.all([
    db.collection("servicos").where("tenantId", "==", tenantId).get(),
    db.collection("profissionais").where("tenantId", "==", tenantId).get(),
  ]);
  const servicosPorId = Object.fromEntries(servicosSnap.docs.map((d) => [d.id, d.data()]));
  const profissionaisPorId = Object.fromEntries(profissionaisSnap.docs.map((d) => [d.id, d.data()]));

  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as any))
    .filter((a) => (a.inicio as Timestamp).toMillis() >= agora.toMillis())
    .map((a) => ({
      id: a.id,
      inicio: (a.inicio as Timestamp).toDate().toISOString(),
      servico: servicosPorId[a.servicoId]?.nome,
      profissional: profissionaisPorId[a.profissionalId]?.nome,
    }));
}
