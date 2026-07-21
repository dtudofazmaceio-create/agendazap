"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  cancelarAgendamento,
  concluirAgendamento,
  criarAgendamento,
  listarAgendamentosDoDia,
} from "@/lib/actions/agendamentos";

type Profissional = { id: string; nome: string };
type Servico = { id: string; nome: string; duracaoMinutos: number };
type Cliente = { id: string; nome: string | null; telefoneWhatsapp: string };
type PacoteCliente = {
  id: string;
  clienteId: string;
  pacoteNome: string;
  creditosTotais: number;
  creditosUsados: number;
  expiraEm: string | null;
};

function hojeISO() {
  return new Date().toISOString().slice(0, 10);
}

export default function AgendaClient({
  profissionais,
  servicos,
  clientes,
  pacotesClientes,
}: {
  profissionais: Profissional[];
  servicos: Servico[];
  clientes: Cliente[];
  pacotesClientes: PacoteCliente[];
}) {
  const [profissionalId, setProfissionalId] = useState(profissionais[0]?.id ?? "");
  const [data, setData] = useState(hojeISO());
  const [clienteSelecionado, setClienteSelecionado] = useState("");
  const [agendamentos, setAgendamentos] = useState<any[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const pacotesDoCliente = useMemo(
    () =>
      pacotesClientes.filter(
        (p) =>
          p.clienteId === clienteSelecionado &&
          p.creditosUsados < p.creditosTotais &&
          (!p.expiraEm || new Date(p.expiraEm) > new Date())
      ),
    [pacotesClientes, clienteSelecionado]
  );

  async function carregar() {
    if (!profissionalId) return;
    const lista = await listarAgendamentosDoDia(profissionalId, data);
    setAgendamentos(lista ?? []);
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profissionalId, data]);

  async function handleCriar(formData: FormData) {
    setErro(null);
    formData.set("profissional_id", profissionalId);
    formData.set("data", data);

    const resultado = await criarAgendamento(formData);
    if (resultado?.error) {
      setErro(resultado.error);
      return;
    }
    await carregar();
  }

  if (profissionais.length === 0) {
    return (
      <p className="text-sm text-neutral-500">
        Cadastre ao menos um profissional antes de criar agendamentos.
      </p>
    );
  }

  return (
    <div className="max-w-2xl">
      <div className="mb-4 flex gap-3">
        <select value={profissionalId} onChange={(e) => setProfissionalId(e.target.value)} className="rounded border px-3 py-2 text-sm">
          {profissionais.map((p) => (
            <option key={p.id} value={p.id}>{p.nome}</option>
          ))}
        </select>
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="rounded border px-3 py-2 text-sm" />
      </div>

      <ul className="mb-6 flex flex-col gap-1">
        {agendamentos.map((a) => {
          const inicio = new Date(a.inicio);
          return (
            <li key={a.id} className="flex items-center justify-between rounded border px-3 py-2 text-sm">
              <span>
                {inicio.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} ·{" "}
                {a.cliente?.nome || a.cliente?.telefoneWhatsapp} · {a.servico?.nome} ·{" "}
                <span className="text-neutral-400">{a.status}</span>
                {a.pacoteClienteId && <span className="text-neutral-400"> · via pacote</span>}
              </span>
              {a.status === "confirmado" && (
                <span className="flex gap-3">
                  <button
                    onClick={() => startTransition(async () => { await concluirAgendamento(a.id); await carregar(); })}
                    className="text-xs text-green-700 underline"
                  >
                    concluir
                  </button>
                  <button
                    onClick={() => startTransition(async () => { await cancelarAgendamento(a.id); await carregar(); })}
                    className="text-xs text-red-600 underline"
                  >
                    cancelar
                  </button>
                </span>
              )}
            </li>
          );
        })}
        {agendamentos.length === 0 && <p className="text-sm text-neutral-500">Nenhum agendamento neste dia.</p>}
      </ul>

      <form action={handleCriar} className="flex flex-col gap-2 rounded border p-4">
        <p className="text-sm font-medium">Novo agendamento</p>
        <div className="flex gap-2">
          <select
            name="cliente_id"
            required
            value={clienteSelecionado}
            onChange={(e) => setClienteSelecionado(e.target.value)}
            className="flex-1 rounded border px-3 py-2 text-sm"
          >
            <option value="">Cliente...</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>{c.nome || c.telefoneWhatsapp}</option>
            ))}
          </select>
          <select name="servico_id" required className="flex-1 rounded border px-3 py-2 text-sm">
            <option value="">Serviço...</option>
            {servicos.map((s) => (
              <option key={s.id} value={s.id}>{s.nome} ({s.duracaoMinutos}min)</option>
            ))}
          </select>
          <input name="hora" type="time" required className="rounded border px-3 py-2 text-sm" />
        </div>

        {clienteSelecionado && pacotesDoCliente.length > 0 && (
          <select name="pacote_cliente_id" className="rounded border px-3 py-2 text-sm">
            <option value="">Pagar avulso (sem usar pacote)</option>
            {pacotesDoCliente.map((p) => (
              <option key={p.id} value={p.id}>
                Usar crédito: {p.pacoteNome} ({p.creditosTotais - p.creditosUsados} restantes)
              </option>
            ))}
          </select>
        )}

        {erro && <p className="text-sm text-red-600">{erro}</p>}
        <button disabled={isPending} className="self-start rounded bg-black px-3 py-2 text-sm text-white">
          Agendar
        </button>
      </form>
    </div>
  );
}
