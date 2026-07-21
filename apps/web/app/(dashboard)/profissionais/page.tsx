import { criarProfissional, listarProfissionais } from "@/lib/actions/profissionais";

export default async function ProfissionaisPage() {
  const profissionais = await listarProfissionais();

  return (
    <div className="max-w-lg">
      <h1 className="text-xl font-semibold">Profissionais</h1>

      <ul className="mt-4 flex flex-col gap-1">
        {profissionais?.map((p) => (
          <li key={p.id} className="rounded border px-3 py-2 text-sm">
            {p.nome} {!p.ativo && <span className="text-neutral-400">(inativo)</span>}
          </li>
        ))}
        {profissionais?.length === 0 && (
          <p className="text-sm text-neutral-500">Nenhum profissional cadastrado ainda.</p>
        )}
      </ul>

      <form action={criarProfissional} className="mt-6 flex gap-2">
        <input
          name="nome"
          placeholder="Nome do profissional"
          required
          className="flex-1 rounded border px-3 py-2 text-sm"
        />
        <button className="rounded bg-black px-3 py-2 text-sm text-white">Adicionar</button>
      </form>
    </div>
  );
}
