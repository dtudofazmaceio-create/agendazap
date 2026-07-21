// Janela de tolerância: o Cloud Scheduler roda a cada 10 minutos, então
// consideramos "hora de mandar o lembrete de Xh antes" qualquer momento
// dentro dos 10 minutos seguintes ao instante exato do gatilho — evita
// tanto perder o envio (se rodar um pouco depois) quanto mandar cedo demais.
const JANELA_MINUTOS = 10;

export function lembretesAEnviarAgora(params: {
  inicioAgendamento: Date;
  agora: Date;
  horasConfiguradas: number[];
  jaEnviados: number[];
}): number[] {
  const { inicioAgendamento, agora, horasConfiguradas, jaEnviados } = params;

  return horasConfiguradas.filter((h) => {
    if (jaEnviados.includes(h)) return false;

    const alvo = new Date(inicioAgendamento.getTime() - h * 60 * 60 * 1000);
    const diffMinutos = (agora.getTime() - alvo.getTime()) / (60 * 1000);

    return diffMinutos >= 0 && diffMinutos < JANELA_MINUTOS;
  });
}
