import { obterRelatorioDoDia } from "@/lib/actions/relatorio";

function hojeISO() {
  return new Date().toISOString().slice(0, 10);
}

export default async function RelatorioPage() {
  const hoje = hojeISO();
  const relatorio = await obterRelatorioDoDia(hoje);

  if (!relatorio) return <p className="text-sm text-neutral-500">Não foi possível carregar o relatório.</p>;

  return (
    <div className="max-w-lg">
      <h1 className="text-xl font-semibold">Relatório de hoje</h1>
      <p className="mt-1 text-sm text-neutral-500">{new Date(hoje + "T00:00:00").toLocaleDateString("pt-BR")}</p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded border p-3">
          <p className="text-2xl font-semibold">{relatorio.total}</p>
          <p className="text-xs text-neutral-500">agendamentos no dia</p>
        </div>
        <div className="rounded border p-3">
          <p className="text-2xl font-semibold">{relatorio.porStatus.concluido ?? 0}</p>
          <p className="text-xs text-neutral-500">concluídos</p>
        </div>
        <div className="rounded border p-3">
          <p className="text-2xl font-semibold">{relatorio.porStatus.cancelado ?? 0}</p>
          <p className="text-xs text-neutral-500">cancelados</p>
        </div>
        <div className="rounded border p-3">
          <p className="text-2xl font-semibold">
            R$ {((relatorio.faturamentoConfirmadoCentavos + relatorio.faturamentoConcluidoCentavos) / 100).toFixed(2)}
          </p>
          <p className="text-xs text-neutral-500">faturamento esperado do dia</p>
        </div>
      </div>

      <h2 className="mt-6 text-sm font-medium">Por profissional</h2>
      <ul className="mt-2 flex flex-col gap-1">
        {relatorio.porProfissional.map((p) => (
          <li key={p.nome} className="rounded border px-3 py-2 text-sm">
            {p.nome} · {p.quantidade} atendimento(s)
          </li>
        ))}
        {relatorio.porProfissional.length === 0 && (
          <p className="text-sm text-neutral-500">Nenhum atendimento hoje.</p>
        )}
      </ul>
    </div>
  );
}
