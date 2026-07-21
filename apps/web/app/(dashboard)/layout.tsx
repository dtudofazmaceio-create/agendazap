import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { db } from "@/lib/firebase/admin";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const usuarioSnap = await db.collection("usuarios").doc(session.uid).get();
  if (!usuarioSnap.exists) redirect("/login");

  const usuario = usuarioSnap.data()!;
  const tenantSnap = await db.collection("tenants").doc(usuario.tenantId).get();
  const tenantData = tenantSnap.data();

  if (tenantData?.status === "inadimplente" || tenantData?.status === "cancelado") {
    redirect("/assinatura");
  }

  const nomeEstabelecimento = tenantData?.nomeEstabelecimento ?? "AgendaZap";

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 border-r bg-neutral-50 p-4">
        <p className="mb-6 font-semibold">{nomeEstabelecimento}</p>
        <nav className="flex flex-col gap-2 text-sm">
          <a href="/agenda">Agenda</a>
          <a href="/relatorio">Relatório do dia</a>
          <a href="/profissionais">Profissionais</a>
          <a href="/servicos">Serviços</a>
          <a href="/clientes">Clientes</a>
          <a href="/pacotes">Pacotes</a>
          <a href="/financeiro">Financeiro</a>
          <a href="/configuracoes">Configurações</a>
        </nav>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
