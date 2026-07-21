import "server-only";
import twilio from "twilio";

// Twilio assina cada request de webhook com HMAC-SHA1 usando o Auth Token.
// Sem essa checagem, qualquer pessoa poderia forjar um POST pro nosso
// endpoint fingindo ser uma mensagem de WhatsApp de um cliente — inclusive
// criando agendamentos falsos, já que o webhook decide em nome de quem agir
// com base só no número de telefone recebido no corpo do POST.
export function validarAssinaturaTwilio(url: string, params: Record<string, string>, assinatura: string | null) {
  if (!assinatura) return false;

  return twilio.validateRequest(process.env.TWILIO_AUTH_TOKEN!, assinatura, url, params);
}
