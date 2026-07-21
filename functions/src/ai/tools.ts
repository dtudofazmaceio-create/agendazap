import type Anthropic from "@anthropic-ai/sdk";
import { db } from "../lib/firestore";
import { verificarDisponibilidade } from "../lib/disponibilidade";
import {
  cancelarAgendamentoViaIA,
  criarAgendamentoViaIA,
  listarAgendamentosFuturosDoCliente,
} from "../lib/agendamentos";
import { iniciarCompraPacote, listarPacotesAtivos } from "../lib/pacotes";

export const definicoesDasTools: Anthropic.Tool[] = [
  {
    name: "listar_profissionais_e_servicos",
    description:
      "Lista os profissionais e serviços disponíveis neste estabelecimento, com duração e preço. Use isso primeiro se o cliente não especificar profissional/serviço claramente.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "verificar_disponibilidade",
    description:
      "Verifica horários livres de um profissional numa data para um serviço. SEMPRE chame isso antes de propor um horário ao cliente — nunca invente horário livre.",
    input_schema: {
      type: "object",
      properties: {
        profissional_id: { type: "string" },
        servico_id: { type: "string" },
        data: { type: "string", description: "Data no formato YYYY-MM-DD" },
      },
      required: ["profissional_id", "servico_id", "data"],
    },
  },
  {
    name: "criar_agendamento",
    description:
      "Cria o agendamento depois que o cliente confirmou um horário específico retornado por verificar_disponibilidade.",
    input_schema: {
      type: "object",
      properties: {
        profissional_id: { type: "string" },
        servico_id: { type: "string" },
        data: { type: "string", description: "YYYY-MM-DD" },
        hora: { type: "string", description: "HH:MM" },
      },
      required: ["profissional_id", "servico_id", "data", "hora"],
    },
  },
  {
    name: "listar_meus_agendamentos",
    description: "Lista os agendamentos futuros confirmados deste cliente. Use antes de cancelar ou remarcar.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "cancelar_agendamento",
    description: "Cancela um agendamento existente do cliente pelo ID retornado por listar_meus_agendamentos.",
    input_schema: {
      type: "object",
      properties: { agendamento_id: { type: "string" } },
      required: ["agendamento_id"],
    },
  },
  {
    name: "listar_pacotes",
    description: "Lista os pacotes de sessões disponíveis para venda neste estabelecimento, com preço e quantidade de sessões.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "comprar_pacote",
    description:
      "Gera um link de pagamento para o cliente comprar um pacote de sessões. Use quando o cliente confirmar que quer comprar um pacote específico. Depois de chamar, compartilhe o link retornado com o cliente na sua resposta.",
    input_schema: {
      type: "object",
      properties: { pacote_id: { type: "string" } },
      required: ["pacote_id"],
    },
  },
  {
    name: "escalonar_para_humano",
    description:
      "Transfere a conversa para um atendente humano. Use quando não conseguir entender o pedido do cliente após tentar esclarecer, ou quando o cliente pedir explicitamente para falar com uma pessoa.",
    input_schema: {
      type: "object",
      properties: { motivo: { type: "string" } },
      required: ["motivo"],
    },
  },
];

export async function executarTool(
  nome: string,
  input: any,
  contexto: { tenantId: string; clienteId: string }
): Promise<{ resultado: any; escalonar?: boolean }> {
  switch (nome) {
    case "listar_profissionais_e_servicos": {
      const [profissionaisSnap, servicosSnap] = await Promise.all([
        db.collection("profissionais").where("tenantId", "==", contexto.tenantId).where("ativo", "==", true).get(),
        db.collection("servicos").where("tenantId", "==", contexto.tenantId).where("ativo", "==", true).get(),
      ]);
      return {
        resultado: {
          profissionais: profissionaisSnap.docs.map((d) => ({ id: d.id, nome: d.data().nome })),
          servicos: servicosSnap.docs.map((d) => ({
            id: d.id,
            nome: d.data().nome,
            duracaoMinutos: d.data().duracaoMinutos,
            precoCentavos: d.data().precoCentavos,
          })),
        },
      };
    }

    case "verificar_disponibilidade": {
      const horarios = await verificarDisponibilidade(
        contexto.tenantId,
        input.profissional_id,
        input.servico_id,
        input.data
      );
      return { resultado: { horarios_livres: horarios } };
    }

    case "criar_agendamento": {
      const resultado = await criarAgendamentoViaIA({
        tenantId: contexto.tenantId,
        clienteId: contexto.clienteId,
        profissionalId: input.profissional_id,
        servicoId: input.servico_id,
        data: input.data,
        hora: input.hora,
      });
      return { resultado };
    }

    case "listar_meus_agendamentos": {
      const agendamentos = await listarAgendamentosFuturosDoCliente(contexto.tenantId, contexto.clienteId);
      return { resultado: { agendamentos } };
    }

    case "cancelar_agendamento": {
      const resultado = await cancelarAgendamentoViaIA(contexto.tenantId, contexto.clienteId, input.agendamento_id);
      return { resultado };
    }

    case "listar_pacotes": {
      const pacotes = await listarPacotesAtivos(contexto.tenantId);
      return {
        resultado: {
          pacotes: pacotes.map((p) => ({
            id: p.id,
            nome: p.nome,
            quantidadeSessoes: p.quantidadeSessoes,
            precoCentavos: p.precoCentavos,
          })),
        },
      };
    }

    case "comprar_pacote": {
      const resultado = await iniciarCompraPacote(contexto.tenantId, contexto.clienteId, input.pacote_id);
      return { resultado };
    }

    case "escalonar_para_humano": {
      return { resultado: { ok: true }, escalonar: true };
    }

    default:
      return { resultado: { error: `Tool desconhecida: ${nome}` } };
  }
}
