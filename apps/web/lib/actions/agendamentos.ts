"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { getTenantContext } from "@/lib/session";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

export async function listarAgendamentosDoDia(profissionalId: string, data: string) {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return [];

  const snap = await db
    .collection("agendamentos")
    .where("tenantId", "==", tenantId)
    .where("profissionalId", "==", profissionalId)
    .where("diaKey", "==", data)
    .get();

  const agendamentos = snap.docs.map((d) => ({ id: d.id, ...d.data() } as any));

  // Join manual com cliente/serviço — sem JOIN nativo no Firestore.
  const [clientesSnap, servicosSnap] = await Promise.all([
    db.collection("clientes").where("tenantId", "==", tenantId).get(),
    db.collection("servicos").where("tenantId", "==", tenantId).get(),
  ]);
  const clientesPorId = Object.fromEntries(clientesSnap.docs.map((d) => [d.id, d.data()]));
  const servicosPorId = Object.fromEntries(servicosSnap.docs.map((d) => [d.id, d.data()]));

  return agendamentos
    .map((a) => ({
      ...a,
      // Timestamp do Firestore não é serializável através da fronteira
      // Server Action -> Client Component; convertendo para ISO string.
      inicio: (a.inicio as Timestamp).toDate().toISOString(),
      fim: (a.fim as Timestamp).toDate().toISOString(),
      cliente: clientesPorId[a.clienteId],
      servico: servicosPorId[a.servicoId],
    }))
    .sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime());
}

export async function criarAgendamento(formData: FormData) {
  const profissionalId = String(formData.get("profissional_id") ?? "");
  const clienteId = String(formData.get("cliente_id") ?? "");
  const servicoId = String(formData.get("servico_id") ?? "");
  const data = String(formData.get("data") ?? ""); // YYYY-MM-DD, usado como diaKey
  const hora = String(formData.get("hora") ?? "");
  const pacoteClienteId = String(formData.get("pacote_cliente_id") ?? "") || null;

  if (!profissionalId || !clienteId || !servicoId || !data || !hora) {
    return { error: "Preencha todos os campos." };
  }

  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada, faça login novamente." };

  const servicoSnap = await db.collection("servicos").doc(servicoId).get();
  if (!servicoSnap.exists || servicoSnap.data()?.tenantId !== tenantId) {
    return { error: "Serviço não encontrado." };
  }
  const duracaoMinutos = servicoSnap.data()!.duracaoMinutos as number;

  if (pacoteClienteId) {
    const pacoteClienteSnap = await db.collection("pacotesClientes").doc(pacoteClienteId).get();
    const pc = pacoteClienteSnap.data();
    if (!pacoteClienteSnap.exists || pc?.tenantId !== tenantId || pc?.clienteId !== clienteId) {
      return { error: "Pacote de créditos inválido para este cliente." };
    }
    if (pc.creditosUsados >= pc.creditosTotais) {
      return { error: "Esse pacote não tem mais créditos disponíveis." };
    }
    if (pc.expiraEm && (pc.expiraEm as Timestamp).toMillis() < Date.now()) {
      return { error: "Esse pacote está expirado." };
    }
  }

  const inicioDate = new Date(`${data}T${hora}:00`);
  const fimDate = new Date(inicioDate.getTime() + duracaoMinutos * 60_000);
  const inicio = Timestamp.fromDate(inicioDate);
  const fim = Timestamp.fromDate(fimDate);

  try {
    await db.runTransaction(async (tx) => {
      // Sem EXCLUDE constraint: a checagem de sobreposição é feita aqui,
      // dentro da transação, comparando em memória contra os agendamentos
      // já existentes do mesmo profissional no mesmo dia. A transação
      // garante que duas gravações concorrentes não passem ambas juntas.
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

      if (conflita) {
        throw new Error("CONFLITO_HORARIO");
      }

      const ref = db.collection("agendamentos").doc();
      tx.set(ref, {
        tenantId,
        profissionalId,
        clienteId,
        servicoId,
        diaKey: data,
        inicio,
        fim,
        status: "confirmado",
        origem: "painel",
        pacoteClienteId,
        lembretesEnviados: [],
        criadoEm: FieldValue.serverTimestamp(),
      });
    });
  } catch (err: any) {
    if (err?.message === "CONFLITO_HORARIO") {
      return { error: "Esse horário já está ocupado para este profissional." };
    }
    return { error: "Erro ao criar agendamento." };
  }

  revalidatePath("/agenda");
  return { success: true };
}

export async function cancelarAgendamento(id: string) {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada." };

  const ref = db.collection("agendamentos").doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.tenantId !== tenantId) {
    return { error: "Agendamento não encontrado." };
  }

  await ref.update({ status: "cancelado" });
  revalidatePath("/agenda");
  return { success: true };
}

// Desconta o crédito do pacote (se houver) SÓ ao concluir o atendimento —
// não ao agendar. Isso evita descontar crédito de um cliente que faltou
// (status ficaria 'no_show', não 'concluido') ou que cancelou.
export async function concluirAgendamento(id: string) {
  const { tenantId } = await getTenantContext();
  if (!tenantId) return { error: "Sessão expirada." };

  const ref = db.collection("agendamentos").doc(id);

  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || snap.data()?.tenantId !== tenantId) {
        throw new Error("NAO_ENCONTRADO");
      }
      const agendamento = snap.data()!;

      if (agendamento.pacoteClienteId) {
        const pacoteClienteRef = db.collection("pacotesClientes").doc(agendamento.pacoteClienteId);
        const pacoteClienteSnap = await tx.get(pacoteClienteRef);
        const pc = pacoteClienteSnap.data();

        if (pacoteClienteSnap.exists && pc && pc.creditosUsados < pc.creditosTotais) {
          tx.update(pacoteClienteRef, { creditosUsados: pc.creditosUsados + 1 });
        }
      }

      tx.update(ref, { status: "concluido" });
    });
  } catch (err: any) {
    if (err?.message === "NAO_ENCONTRADO") return { error: "Agendamento não encontrado." };
    return { error: "Erro ao concluir agendamento." };
  }

  revalidatePath("/agenda");
  return { success: true };
}
