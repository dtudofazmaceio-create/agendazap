import "server-only";

// Sandbox por padrão — trocar ASAAS_API_URL pra api.asaas.com/v3 em produção.
const BASE_URL = process.env.ASAAS_API_URL ?? "https://sandbox.asaas.com/api/v3";

async function asaasFetch(caminho: string, init?: RequestInit) {
  const res = await fetch(`${BASE_URL}${caminho}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      access_token: process.env.ASAAS_API_KEY!,
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const detalhe = await res.text();
    throw new Error(`Asaas ${caminho} falhou: ${res.status} ${detalhe}`);
  }

  return res.json();
}

export async function criarClienteAsaas(params: { nome: string; email: string }) {
  return asaasFetch("/customers", {
    method: "POST",
    body: JSON.stringify({ name: params.nome, email: params.email }),
  });
}
