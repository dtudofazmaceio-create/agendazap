import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { db } from "@/lib/firebase/admin";

export default async function AssinaturaPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const usuarioSnap = await db.collection("usuarios").doc(session.uid).get();
  if (!usuarioSnap.exists) redirect("/login");

  const tenantId = usuarioSnap.data()!.tenantId;
  const tenantSnap = await db.collection("tenants").doc(tenantId).get();
  const tenant = tenantSnap.data()!;

  if (tenant.status === "ativo" || tenant.status === "trial") {
    redirect("/agenda");
  }

  const ultimoPagamentoSnap = await db
    .collection("pagamentos")
    .where("tenantId", "==", tenantId)
    .where("tipo", "==", "assinatura_saas")
    .orderBy("criadoEm", "desc")
    .limit(1)
    .get();

  const ultimoPagamento = ultimoPagamentoSnap.docs[0]?.data();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 text-center">
      <h1 className="text-xl font-semibold text-red-600">Assinatura pendente</h1>
      <p className="mt-2 text-sm text-neutral-600">
        {tenant.status === "cancelado"
          ? "Sua assinatura do AgendaZap está cancelada."
          : "Identificamos um pagamento em atraso na sua assinatura do AgendaZap. O acesso ao painel fica temporariamente bloqueado até a regularização."}
      </p>

      {ultimoPagamento?.invoiceUrl && (
        <a
          href={ultimoPagamento.invoiceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 rounded bg-black px-4 py-2 text-sm text-white"
        >
          Pagar agora
        </a>
      )}

      <p className="mt-6 text-xs text-neutral-400">
        Assim que o pagamento for confirmado pelo Asaas, seu acesso volta automaticamente.
      </p>
    </main>
  );
}
