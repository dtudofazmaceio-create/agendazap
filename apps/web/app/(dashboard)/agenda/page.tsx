import { listarProfissionais } from "@/lib/actions/profissionais";
import { listarServicos } from "@/lib/actions/servicos";
import { listarClientes } from "@/lib/actions/clientes";
import { listarPacotesClientesDoTenant } from "@/lib/actions/pacotes";
import AgendaClient from "./AgendaClient";

export default async function AgendaPage() {
  const [profissionais, servicos, clientes, pacotesClientes] = await Promise.all([
    listarProfissionais(),
    listarServicos(),
    listarClientes(),
    listarPacotesClientesDoTenant(),
  ]);

  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold">Agenda</h1>
      <AgendaClient
        profissionais={profissionais ?? []}
        servicos={servicos ?? []}
        clientes={clientes ?? []}
        pacotesClientes={pacotesClientes ?? []}
      />
    </div>
  );
}
