import "server-only";

const TWILIO_API_URL = (accountSid: string) =>
  `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;

// Envia uma mensagem de WhatsApp pelo número Twilio do PRÓPRIO AgendaZap
// (variável de ambiente TWILIO_WHATSAPP_FROM). Isso é uma simplificação
// deliberada do MVP: o certo em produção é cada tenant ter seu próprio
// número WhatsApp dedicado via Twilio (é isso que permite identificar de
// qual tenant é a mensagem recebida no webhook — ver comentário em
// app/api/whatsapp/webhook/route.ts). Provisionar número por tenant é
// trabalho de onboarding que ainda não construímos; por ora, todo mundo
// em dev/teste usa o Twilio WhatsApp Sandbox, que é um único número
// compartilhado — funciona para 1 tenant de teste, não para vários.
export async function enviarMensagemWhatsapp(paraE164: string, texto: string) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID!;
  const authToken = process.env.TWILIO_AUTH_TOKEN!;
  const from = process.env.TWILIO_WHATSAPP_FROM!; // ex.: "whatsapp:+14155238886"

  const body = new URLSearchParams({
    From: from.startsWith("whatsapp:") ? from : `whatsapp:${from}`,
    To: `whatsapp:${paraE164}`,
    Body: texto,
  });

  const res = await fetch(TWILIO_API_URL(accountSid), {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  if (!res.ok) {
    const detalhe = await res.text();
    throw new Error(`Falha ao enviar WhatsApp via Twilio: ${res.status} ${detalhe}`);
  }

  return res.json();
}
