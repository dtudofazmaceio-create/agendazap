import { NextResponse } from "next/server";
import { validarAssinaturaTwilio } from "@/lib/whatsapp/validarAssinatura";
import {
  encontrarOuCriarCliente,
  encontrarOuCriarConversaAtiva,
  encontrarTenantPorNumeroWhatsapp,
  registrarMensagem,
} from "@/lib/whatsapp/conversa";
import { db } from "@/lib/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";

// Twilio manda o corpo como application/x-www-form-urlencoded, não JSON.
async function parseFormData(request: Request) {
  const texto = await request.text();
  const params = new URLSearchParams(texto);
  return Object.fromEntries(params.entries());
}

function normalizarNumero(campoWhatsapp: string) {
  // Twilio manda o número como "whatsapp:+5582999999999"
  return campoWhatsapp.replace(/^whatsapp:/, "");
}

function twiml() {
  // Resposta vazia de propósito: a IA processa em background (Cloud
  // Function disparada pela gravação em `filaMensagens`, ver
  // functions/src/index.ts) e envia a resposta depois via REST API do
  // Twilio, sem depender da janela de ~15s de resposta do webhook.
  return new NextResponse(`<Response></Response>`, { headers: { "Content-Type": "text/xml" } });
}

export async function POST(request: Request) {
  const params = await parseFormData(request);
  const assinatura = request.headers.get("X-Twilio-Signature");
  const url = request.url;

  if (!validarAssinaturaTwilio(url, params, assinatura)) {
    return new NextResponse("Assinatura inválida.", { status: 403 });
  }

  const de = normalizarNumero(params.From ?? "");
  const para = normalizarNumero(params.To ?? "");
  const corpo = params.Body ?? "";
  const whatsappMessageId = params.MessageSid;

  if (!de || !para) return twiml();

  const tenant = await encontrarTenantPorNumeroWhatsapp(para);
  if (!tenant) {
    console.warn(`Webhook WhatsApp: nenhum tenant encontrado para o número ${para}`);
    return twiml();
  }

  const cliente = await encontrarOuCriarCliente(tenant.id, de);
  const conversa = await encontrarOuCriarConversaAtiva(tenant.id, cliente.id);

  await registrarMensagem(tenant.id, conversa.id, "recebida", corpo, whatsappMessageId);

  // Só enfileira — o processamento de IA acontece assíncrono na Cloud Function.
  await db.collection("filaMensagens").add({
    tenantId: tenant.id,
    clienteId: cliente.id,
    conversaId: conversa.id,
    telefoneWhatsapp: de,
    corpo,
    processado: false,
    criadoEm: FieldValue.serverTimestamp(),
  });

  return twiml();
}
