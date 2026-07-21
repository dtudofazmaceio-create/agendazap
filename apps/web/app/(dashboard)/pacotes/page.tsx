import { criarPacote, listarPacotes, listarPacotesClientesDoTenant, venderPacotePresencial } from "@/lib/actions/pacotes";
import { listarServicos } from "@/lib/actions/servicos";
import { listarClientes } from "@/lib/actions/clientes";

export default async function PacotesPage() {
  const [pacotes, vendas, servicos, clientes] = await Promise.all([
    listarPacotes(),
    listarPacotesClientesDoTenant(),
    listarServicos(),
    listarClientes(),
  ]);

  return (
    <div className="max-w-2xl">
      <h1 className="text-xl font-semibold">Pacotes</h1>

      <section className="mt-4">
        <h2 className="text-sm font-medium">Pacotes disponíveis</h2>
        <ul className="mt-2 flex flex-col gap-1">
          {pacotes.map((p) => (
            <li key={p.id} className="rounded border px-3 py-2 text-sm">
              {p.nome} · {p.quantidadeSessoes} sessões · R$ {(p.precoCentavos / 100).toFixed(2)}
              {p.validadeDias ? ` · válido ${p.validadeDias} dias` : ""}
            </li>
          ))}
          {pacotes.length === 0 && <p className="text-sm text-neutral-500">Nenhum pacote cadastrado ainda.</p>}
        </ul>

        <form action={criarPacote} className="mt-3 flex flex-col gap-2 rounded border p-3">
          <p className="text-sm font-medium">Novo pacote</p>
          <input name="nome" placeholder="Nome do pacote" required className="rounded border px-3 py-2 text-sm" />
          <select name="servico_id" className="rounded border px-3 py-2 text-sm">
            <option value="">Serviço vinculado (opcional)</option>
            {servicos.map((s) => (
              <option key={s.id} value={s.id}>{s.nome}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <input name="quantidade_sessoes" type="number" placeholder="Qtd. sessões" required className="flex-1 rounded border px-3 py-2 text-sm" />
            <input name="preco_reais" type="number" step="0.01" placeholder="Preço (R$)" required className="flex-1 rounded border px-3 py-2 text-sm" />
            <input name="validade_dias" type="number" placeholder="Validade (dias, opcional)" className="flex-1 rounded border px-3 py-2 text-sm" />
          </div>
          <button className="self-start rounded bg-black px-3 py-2 text-sm text-white">Criar pacote</button>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-medium">Créditos dos clientes</h2>
        <ul className="mt-2 flex flex-col gap-1">
          {vendas.map((v) => (
            <li key={v.id} className="rounded border px-3 py-2 text-sm">
              {v.clienteNome} · {v.pacoteNome} · {v.creditosUsados}/{v.creditosTotais} usados
              {v.expiraEm && ` · expira ${new Date(v.expiraEm).toLocaleDateString("pt-BR")}`}
            </li>
          ))}
          {vendas.length === 0 && <p className="text-sm text-neutral-500">Nenhum pacote vendido ainda.</p>}
        </ul>

        <form action={venderPacotePresencial} className="mt-3 flex gap-2 rounded border p-3">
          <select name="cliente_id" required className="flex-1 rounded border px-3 py-2 text-sm">
            <option value="">Cliente...</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>{c.nome || c.telefoneWhatsapp}</option>
            ))}
          </select>
          <select name="pacote_id" required className="flex-1 rounded border px-3 py-2 text-sm">
            <option value="">Pacote...</option>
            {pacotes.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}</option>
            ))}
          </select>
          <button className="rounded bg-black px-3 py-2 text-sm text-white">Registrar venda presencial</button>
        </form>
      </section>
    </div>
  );
}
