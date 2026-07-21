import { db } from "./firestore";
import { Timestamp } from "firebase-admin/firestore";

const DIAS: Record<number, string> = { 0: "dom", 1: "seg", 2: "ter", 3: "qua", 4: "qui", 5: "sex", 6: "sab" };

function paraMinutos(horaStr: string) {
  const [h, m] = horaStr.split(":").map(Number);
  return h * 60 + m;
}

function paraHoraStr(minutos: number) {
  const h = Math.floor(minutos / 60)
    .toString()
    .padStart(2, "0");
  const m = (minutos % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

// Retorna horários livres (strings "HH:MM") para um profissional numa data,
// considerando o serviço pedido (duração) e os agendamentos já existentes.
// Granularidade de 30 em 30 minutos — suficiente para o MVP.
export async function verificarDisponibilidade(
  tenantId: string,
  profissionalId: string,
  servicoId: string,
  data: string // YYYY-MM-DD
): Promise<string[]> {
  const [profissionalSnap, servicoSnap, agendamentosSnap] = await Promise.all([
    db.collection("profissionais").doc(profissionalId).get(),
    db.collection("servicos").doc(servicoId).get(),
    db
      .collection("agendamentos")
      .where("tenantId", "==", tenantId)
      .where("profissionalId", "==", profissionalId)
      .where("diaKey", "==", data)
      .where("status", "in", ["pendente", "confirmado"])
      .get(),
  ]);

  if (!profissionalSnap.exists || !servicoSnap.exists) return [];

  const duracaoMinutos = servicoSnap.data()!.duracaoMinutos as number;
  const horariosPadrao = profissionalSnap.data()!.horariosPadrao ?? {};

  const diaSemana = DIAS[new Date(`${data}T00:00:00`).getDay()];
  const intervalos: [string, string][] = horariosPadrao[diaSemana] ?? [];
  if (intervalos.length === 0) return [];

  const ocupados = agendamentosSnap.docs.map((d) => {
    const dados = d.data();
    return {
      inicio: (dados.inicio as Timestamp).toDate(),
      fim: (dados.fim as Timestamp).toDate(),
    };
  });

  const livres: string[] = [];

  for (const [inicioStr, fimStr] of intervalos) {
    const inicioJanela = paraMinutos(inicioStr);
    const fimJanela = paraMinutos(fimStr);

    for (let candidato = inicioJanela; candidato + duracaoMinutos <= fimJanela; candidato += 30) {
      const candidatoInicio = new Date(`${data}T00:00:00`);
      candidatoInicio.setMinutes(candidato);
      const candidatoFim = new Date(candidatoInicio.getTime() + duracaoMinutos * 60_000);

      const conflita = ocupados.some(
        (o) => candidatoInicio < o.fim && candidatoFim > o.inicio
      );

      if (!conflita) livres.push(paraHoraStr(candidato));
    }
  }

  return livres;
}
