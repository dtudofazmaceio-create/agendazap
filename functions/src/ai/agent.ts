import Anthropic from "@anthropic-ai/sdk";
import { db } from "../lib/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { definicoesDasTools, executarTool } from "./tools";
import { cancelarAgendamentoViaIA } from "../lib/agendamentos";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Verifique o nome do modelo atual em docs.anthropic.com antes de ir pra
// produção — strings de modelo mudam com o tempo e isto não é validado
// automaticamente.
const MODELO = "claude-sonnet-5";
const MAX_ITERACOES_TOOL = 5;
const MAX_TENTATIVAS_ANTES_DE_ESCALONAR = 2;

function montarSystemPrompt(tenant: any, dataHoraAtual: string) {
  return `Você é a recepcionista de IA do estabelecimento "${tenant.nomeEstabelecimento}", que atende clientes pelo WhatsApp.

Data e hora atual: ${dataHoraAtual} (fuso ${tenant.timezone ?? "America/Sao_Paulo"}).

Regras importantes:
- Seja breve e direto, como uma mensagem de WhatsApp — sem formatação markdown, sem listas longas.
- NUNCA proponha um horário sem antes chamar verificar_disponibilidade. Nunca invente horário livre.
- Confirme com o cliente antes de chamar criar_agendamento.
- Se o cliente quiser cancelar ou remarcar, use listar_meus_agendamentos primeiro para saber do que ele está falando.
- Se o cliente perguntar sobre pacotes ou quiser comprar sessões com desconto, use listar_pacotes. Ao confirmar a compra, use comprar_pacote e envie o link de pagamento retornado — o crédito só é liberado quando o pagamento é confirmado, então avise o cliente disso.
- Se depois de tentar esclarecer você ainda não entender o que o cliente quer, use a tool escalonar_para_humano em vez de ficar perguntando de novo.
- Fale em português do Brasil, tom cordial e profissional.`;
}

export async function processarMensagemDeIA(params: {
  tenantId: string;
  clienteId: string;
  conversaId: string;
  mensagemTexto: string;
}) {
  const { tenantId, clienteId, conversaId, mensagemTexto } = params;

  const [tenantSnap, clienteSnap, conversaSnap] = await Promise.all([
    db.collection("tenants").doc(tenantId).get(),
    db.collection("clientes").doc(clienteId).get(),
    db.collection("conversas").doc(conversaId).get(),
  ]);

  const tenant = tenantSnap.data()!;
  const cliente = clienteSnap.data()!;
  const conversa = conversaSnap.data()!;

  // Gate de LGPD: sem consentimento registrado, a IA não age em nome do
  // cliente — só pede o consentimento. Isso satisfaz o requisito
  // não-negociável de "consentimento do cliente final para uso de IA".
  if (!cliente.consentimentoIaEm) {
    const respostaAfirmativa = /\b(sim|aceito|concordo|pode|ok|claro)\b/i.test(mensagemTexto);

    if (respostaAfirmativa) {
      await db.collection("clientes").doc(clienteId).update({
        consentimentoIaEm: FieldValue.serverTimestamp(),
      });
      return {
        resposta: "Perfeito, obrigado! Como posso te ajudar? Você quer marcar, remarcar ou cancelar um horário?",
        escalonar: false,
      };
    }

    return {
      resposta:
        `Olá! Aqui é a assistente virtual do ${tenant.nomeEstabelecimento}. ` +
        "Antes de começar, preciso do seu consentimento para te atender por aqui usando IA, que vai poder consultar e criar agendamentos em seu nome. Posso continuar? Responda 'sim' para aceitar.",
      escalonar: false,
    };
  }

  // Resposta a um lembrete automático: tratado à parte do loop geral de
  // tool calling — reconhecer "sim"/"não" não precisa de LLM.
  let notaDeContexto = "";
  const contexto = conversa.contexto ?? {};

  if (contexto.aguardandoRespostaLembrete && contexto.agendamentoId) {
    const afirmativo = /\b(sim|confirmo|confirmado|ok|beleza|pode ser)\b/i.test(mensagemTexto);
    const negativo = /\b(n[aã]o|nao posso|cancela|preciso remarcar|impossivel|imposs[ií]vel)\b/i.test(
      mensagemTexto
    );

    if (afirmativo && !negativo) {
      await db.collection("conversas").doc(conversaId).update({
        contexto: {},
        atualizadoEm: FieldValue.serverTimestamp(),
      });
      return { resposta: "Perfeito, te esperamos! Até lá. 😊", escalonar: false };
    }

    if (negativo) {
      const cancelamento = await cancelarAgendamentoViaIA(tenantId, clienteId, contexto.agendamentoId);
      await db.collection("conversas").doc(conversaId).update({
        contexto: {},
        atualizadoEm: FieldValue.serverTimestamp(),
      });
      notaDeContexto = cancelamento.ok
        ? "\n\nContexto do sistema: o cliente respondeu que NÃO pode comparecer ao horário lembrado, e o agendamento antigo já foi cancelado automaticamente. Ofereça ativamente ajudar a remarcar — pergunte qual profissional/serviço e quando ele gostaria, e use verificar_disponibilidade antes de propor horários."
        : "";
    }
    // Nem afirmativo nem negativo reconhecido: cai no fluxo normal abaixo,
    // com o contexto de lembrete ainda ativo até a próxima mensagem esclarecer.
  }

  const historicoSnap = await db
    .collection("mensagens")
    .where("conversaId", "==", conversaId)
    .orderBy("criadoEm", "desc")
    .limit(10)
    .get();

  const historico = historicoSnap.docs
    .reverse()
    .map((d) => d.data())
    .map((m): Anthropic.MessageParam => ({
      role: m.direcao === "recebida" ? "user" : "assistant",
      content: m.conteudo,
    }));

  const dataHoraAtual = new Date().toLocaleString("pt-BR", { timeZone: tenant.timezone ?? "America/Sao_Paulo" });

  const mensagens: Anthropic.MessageParam[] = [...historico, { role: "user", content: mensagemTexto }];

  let escalonar = false;
  let usouToolResolutiva = false;
  let textoFinal = "";

  for (let i = 0; i < MAX_ITERACOES_TOOL; i++) {
    const resposta = await anthropic.messages.create({
      model: MODELO,
      max_tokens: 1024,
      system: montarSystemPrompt(tenant, dataHoraAtual) + notaDeContexto,
      messages: mensagens,
      tools: definicoesDasTools,
    });

    const blocosDeTexto = resposta.content.filter((b): b is Anthropic.TextBlock => b.type === "text");
    textoFinal = blocosDeTexto.map((b) => b.text).join("\n");

    if (resposta.stop_reason !== "tool_use") break;

    mensagens.push({ role: "assistant", content: resposta.content });

    const blocosDeTool = resposta.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
    );

    const resultadosDasTools: Anthropic.ToolResultBlockParam[] = [];

    for (const bloco of blocosDeTool) {
      const { resultado, escalonar: pediuEscalonar } = await executarTool(bloco.name, bloco.input, {
        tenantId,
        clienteId,
      });

      if (pediuEscalonar) escalonar = true;
      if (bloco.name === "criar_agendamento" || bloco.name === "cancelar_agendamento") {
        if (!resultado.error) usouToolResolutiva = true;
      }

      resultadosDasTools.push({
        type: "tool_result",
        tool_use_id: bloco.id,
        content: JSON.stringify(resultado),
      });
    }

    mensagens.push({ role: "user", content: resultadosDasTools });

    if (escalonar) break;
  }

  // Escalonamento por tentativas repetidas sem resolução — separado do
  // escalonamento explícito que o modelo pode pedir via tool.
  let tentativasFalhas = conversa.tentativasFalhas ?? 0;
  if (usouToolResolutiva || escalonar) {
    tentativasFalhas = 0;
  } else {
    tentativasFalhas += 1;
  }

  if (tentativasFalhas >= MAX_TENTATIVAS_ANTES_DE_ESCALONAR && !usouToolResolutiva) {
    escalonar = true;
    textoFinal =
      textoFinal ||
      "Vou te transferir para um de nossos atendentes, que continua o atendimento por aqui.";
  }

  await db.collection("conversas").doc(conversaId).update({
    tentativasFalhas,
    status: escalonar ? "aguardando_humano" : "ia",
    atualizadoEm: FieldValue.serverTimestamp(),
  });

  return { resposta: textoFinal || "Desculpe, não consegui processar sua mensagem agora.", escalonar };
}
