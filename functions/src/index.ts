import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { db } from "./lib/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { processarMensagemDeIA } from "./ai/agent";
import { enviarMensagemWhatsapp } from "./whatsapp/twilio";

export { enviarLembretes } from "./lembretes/enviarLembretes";
export { iniciarCobrancaTrialsVencidos } from "./billing/iniciarCobrancaTrialsVencidos";

setGlobalOptions({ region: "southamerica-east1", maxInstances: 10 });

export const processarMensagemPendente = onDocumentCreated(
  { document: "filaMensagens/{filaId}", timeoutSeconds: 120, memory: "512MiB" },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const item = snap.data();
    const { tenantId, clienteId, conversaId, telefoneWhatsapp, corpo } = item;

    try {
      const { resposta } = await processarMensagemDeIA({
        tenantId,
        clienteId,
        conversaId,
        mensagemTexto: corpo,
      });

      await db.collection("mensagens").add({
        tenantId,
        conversaId,
        direcao: "enviada",
        conteudo: resposta,
        criadoEm: FieldValue.serverTimestamp(),
      });

      await enviarMensagemWhatsapp(telefoneWhatsapp, resposta);

      await snap.ref.update({ processado: true, processadoEm: FieldValue.serverTimestamp() });
    } catch (err) {
      console.error("Erro processando mensagem da fila:", err);

      // Falha na IA não pode deixar o cliente sem resposta nenhuma —
      // manda uma mensagem genérica e escalona pra humano.
      await db.collection("conversas").doc(conversaId).update({ status: "aguardando_humano" });
      await enviarMensagemWhatsapp(
        telefoneWhatsapp,
        "Desculpe, tive um problema técnico agora. Um de nossos atendentes vai te responder em breve."
      );
      await snap.ref.update({ processado: true, erro: String(err) });
    }
  }
);
