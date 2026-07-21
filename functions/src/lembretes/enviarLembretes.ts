import { onSchedule } from "firebase-functions/v2/scheduler";
import { db } from "../lib/firestore";
import { Timestamp, FieldValue } from "firebase-admin/firestore";
import { enviarMensagemWhatsapp } from "../whatsapp/twilio";
import { lembretesAEnviarAgora } from "./regra";

// Roda a cada 10 minutos. A janela de lookahead (25h) cobre com folga o
// maior valor plausível de `lembretesHoras` configurado por um tenant
// (24h) — se um tenant configurar lembrete de 48h antes, esta consulta
// PRECISA ter o limite superior ajustado, ou o lembrete nunca vai disparar.
const LOOKAHEAD_HORAS = 25;

export const enviarLembretes = onSchedule(
  { schedule: "every 10 minutes", region: "southamerica-east1", timeoutSeconds: 300 },
  async () => {
    const agora = new Date();
    const limite = new Date(agora.getTime() + LOOKAHEAD_HORAS * 60 * 60 * 1000);

    const agendamentosSnap = await db
      .collection("agendamentos")
      .where("status", "==", "confirmado")
      .where("inicio", ">=", Timestamp.fromDate(agora))
      .where("inicio", "<=", Timestamp.fromDate(limite))
      .get();

    if (agendamentosSnap.empty) return;

    // Cache de tenants/clientes/serviços/profissionais pra não repetir leitura
    // por agendamento — o volume de um scan de 25h é pequeno o bastante pra
    // isso caber em memória tranquilamente no MVP.
    const tenantsCache = new Map<string, any>();
    const clientesCache = new Map<string, any>();
    const servicosCache = new Map<string, any>();
    const profissionaisCache = new Map<string, any>();

    async function obterComCache(cache: Map<string, any>, colecao: string, id: string) {
      if (cache.has(id)) return cache.get(id);
      const snap = await db.collection(colecao).doc(id).get();
      const dado = snap.exists ? snap.data() : null;
      cache.set(id, dado);
      return dado;
    }

    for (const doc of agendamentosSnap.docs) {
      const agendamento = doc.data();

      const tenant = await obterComCache(tenantsCache, "tenants", agendamento.tenantId);
      if (!tenant) continue;

      const horasConfiguradas: number[] = tenant.lembretesHoras ?? [24, 2];
      const jaEnviados: number[] = agendamento.lembretesEnviados ?? [];

      const aEnviar = lembretesAEnviarAgora({
        inicioAgendamento: (agendamento.inicio as Timestamp).toDate(),
        agora,
        horasConfiguradas,
        jaEnviados,
      });

      if (aEnviar.length === 0) continue;

      const [cliente, servico, profissional] = await Promise.all([
        obterComCache(clientesCache, "clientes", agendamento.clienteId),
        obterComCache(servicosCache, "servicos", agendamento.servicoId),
        obterComCache(profissionaisCache, "profissionais", agendamento.profissionalId),
      ]);
      if (!cliente) continue;

      const horaFormatada = (agendamento.inicio as Timestamp)
        .toDate()
        .toLocaleString("pt-BR", { timeZone: tenant.timezone ?? "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

      const texto =
        `Lembrete: você tem ${servico?.nome ?? "um horário"} marcado com ${profissional?.nome ?? "a gente"} ` +
        `em ${horaFormatada} no ${tenant.nomeEstabelecimento}. Confirma? Responda SIM para confirmar ou NAO se precisar remarcar.`;

      try {
        await enviarMensagemWhatsapp(cliente.telefoneWhatsapp, texto);

        await db.collection("mensagens").add({
          tenantId: agendamento.tenantId,
          conversaId: null, // lembrete é iniciado pelo sistema, fora de uma conversa em andamento
          direcao: "enviada",
          conteudo: texto,
          criadoEm: FieldValue.serverTimestamp(),
        });

        // Marca a conversa ativa do cliente (se houver) como "aguardando
        // resposta de lembrete" — é isso que faz o agente de IA entender
        // que um "não" a seguir é sobre ESTE agendamento específico.
        const conversaSnap = await db
          .collection("conversas")
          .where("tenantId", "==", agendamento.tenantId)
          .where("clienteId", "==", agendamento.clienteId)
          .where("status", "in", ["ia", "aguardando_humano"])
          .limit(1)
          .get();

        const contextoLembrete = { aguardandoRespostaLembrete: true, agendamentoId: doc.id };

        if (!conversaSnap.empty) {
          await conversaSnap.docs[0].ref.update({ contexto: contextoLembrete, status: "ia" });
        } else {
          await db.collection("conversas").add({
            tenantId: agendamento.tenantId,
            clienteId: agendamento.clienteId,
            status: "ia",
            tentativasFalhas: 0,
            contexto: contextoLembrete,
            criadoEm: FieldValue.serverTimestamp(),
            atualizadoEm: FieldValue.serverTimestamp(),
          });
        }

        await doc.ref.update({ lembretesEnviados: FieldValue.arrayUnion(...aEnviar) });
      } catch (err) {
        console.error(`Falha ao enviar lembrete do agendamento ${doc.id}:`, err);
        // Não marca como enviado — tenta de novo no próximo ciclo de 10min.
      }
    }
  }
);
