import { atualizarLembretes, atualizarNumeroWhatsapp, obterTenant } from "@/lib/actions/tenant";

export default async function ConfiguracoesPage() {
  const tenant = await obterTenant();

  return (
    <div className="max-w-lg">
      <h1 className="text-xl font-semibold">Configurações</h1>

      <section className="mt-6">
        <h2 className="text-sm font-medium">Número de WhatsApp</h2>
        <p className="mt-1 text-sm text-neutral-500">
          É este número que a IA usa para atender seus clientes. Precisa ser o mesmo número
          configurado no Twilio (sandbox durante os testes, número dedicado em produção).
        </p>

        <form action={atualizarNumeroWhatsapp} className="mt-3 flex gap-2">
          <input
            name="whatsapp_numero"
            placeholder="+5582999999999"
            defaultValue={tenant?.whatsappNumero ?? ""}
            className="flex-1 rounded border px-3 py-2 text-sm"
          />
          <button className="rounded bg-black px-3 py-2 text-sm text-white">Salvar</button>
        </form>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-medium">Lembretes automáticos</h2>
        <p className="mt-1 text-sm text-neutral-500">
          Quantas horas antes do horário o cliente recebe um lembrete pelo WhatsApp. Separe por vírgula.
        </p>

        <form action={atualizarLembretes} className="mt-3 flex gap-2">
          <input
            name="lembretes_horas"
            placeholder="24, 2"
            defaultValue={(tenant?.lembretesHoras ?? [24, 2]).join(", ")}
            className="flex-1 rounded border px-3 py-2 text-sm"
          />
          <button className="rounded bg-black px-3 py-2 text-sm text-white">Salvar</button>
        </form>
      </section>

      <section className="mt-8 rounded border p-3 text-sm text-neutral-500">
        <strong className="text-neutral-700">Status da assinatura:</strong> {tenant?.status}
        <br />
        <span className="text-xs">O recibo gerado pelo AgendaZap não é nota fiscal.</span>
      </section>
    </div>
  );
}
