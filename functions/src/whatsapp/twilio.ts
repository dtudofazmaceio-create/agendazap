// NOTA DE DÍVIDA TÉCNICA: este arquivo duplica apps/web/lib/whatsapp/twilio.ts.
// Cloud Functions e Next.js são dois pacotes Node separados neste monorepo
// (cada um com seu próprio package.json/build), então compartilhar código
// exigiria um pacote npm interno (ex.: packages/shared) com workspaces
// configurados — deixei isso fora do escopo desta fatia para não travar
// a entrega da IA. Se esse arquivo mudar, replicar a mudança no outro.
const TWILIO_API_URL = (accountSid: string) =>
  `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;

export async function enviarMensagemWhatsapp(paraE164: string, texto: string) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID!;
  const authToken = process.env.TWILIO_AUTH_TOKEN!;
  const from = process.env.TWILIO_WHATSAPP_FROM!;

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
}
