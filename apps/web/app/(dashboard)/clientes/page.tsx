import { criarCliente, listarClientes } from "@/lib/actions/clientes";

export default async function ClientesPage() {
  const clientes = await listarClientes();

  return (
    <div className="max-w-lg">
      <h1 className="text-xl font-semibold">Clientes</h1>

      <ul className="mt-4 flex flex-col gap-1">
        {clientes.map((c) => (
          <li key={c.id} className="rounded border px-3 py-2 text-sm">
            {c.nome || "(sem nome)"} · {c.telefoneWhatsapp}
          </li>
        ))}
        {clientes.length === 0 && (
          <p className="text-sm text-neutral-500">Nenhum cliente cadastrado ainda.</p>
        )}
      </ul>

      <form action={criarCliente} className="mt-6 flex flex-col gap-2">
        <input name="nome" placeholder="Nome (opcional)" className="rounded border px-3 py-2 text-sm" />
        <input name="telefone" placeholder="WhatsApp, ex: 82 99999-9999" required className="rounded border px-3 py-2 text-sm" />
        <button className="rounded bg-black px-3 py-2 text-sm text-white">Adicionar</button>
      </form>
    </div>
  );
}
