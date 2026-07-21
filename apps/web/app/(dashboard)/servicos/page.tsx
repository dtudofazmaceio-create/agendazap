import { criarServico, listarServicos } from "@/lib/actions/servicos";

export default async function ServicosPage() {
  const servicos = await listarServicos();

  return (
    <div className="max-w-lg">
      <h1 className="text-xl font-semibold">Serviços</h1>

      <ul className="mt-4 flex flex-col gap-1">
        {servicos.map((s) => (
          <li key={s.id} className="flex justify-between rounded border px-3 py-2 text-sm">
            <span>{s.nome} · {s.duracaoMinutos}min</span>
            <span>R$ {(s.precoCentavos / 100).toFixed(2)}</span>
          </li>
        ))}
        {servicos.length === 0 && (
          <p className="text-sm text-neutral-500">Nenhum serviço cadastrado ainda.</p>
        )}
      </ul>

      <form action={criarServico} className="mt-6 flex flex-col gap-2">
        <input name="nome" placeholder="Nome do serviço" required className="rounded border px-3 py-2 text-sm" />
        <div className="flex gap-2">
          <input name="duracao_minutos" type="number" placeholder="Duração (min)" required className="flex-1 rounded border px-3 py-2 text-sm" />
          <input name="preco_reais" type="number" step="0.01" placeholder="Preço (R$)" required className="flex-1 rounded border px-3 py-2 text-sm" />
        </div>
        <button className="rounded bg-black px-3 py-2 text-sm text-white">Adicionar</button>
      </form>
    </div>
  );
}
