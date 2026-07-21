"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase/client";

export default function SignupPage() {
  const router = useRouter();

  const [nomeEstabelecimento, setNomeEstabelecimento] = useState("");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCarregando(true);

    try {
      // 1. Cria o usuário no Firebase Auth
      const credencial = await createUserWithEmailAndPassword(auth, email, senha);
      const idToken = await credencial.user.getIdToken();

      // 2. Troca o ID token por um cookie de sessão httpOnly
      const sessaoRes = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      if (!sessaoRes.ok) throw new Error("Não foi possível iniciar a sessão.");

      // 3. Cria tenant + usuario + assinatura trial no Firestore via Admin SDK
      const onboardingRes = await fetch("/api/onboarding/create-tenant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: credencial.user.uid, nomeEstabelecimento, nome, email }),
      });

      if (!onboardingRes.ok) {
        const body = await onboardingRes.json().catch(() => ({}));
        throw new Error(body.error ?? "Não foi possível concluir o cadastro do estabelecimento.");
      }

      router.push("/agenda");
      router.refresh();
    } catch (err: any) {
      setErro(traduzErro(err?.code) ?? err?.message ?? "Erro ao criar conta.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <h1 className="mb-1 text-2xl font-semibold">Criar conta no AgendaZap</h1>
      <p className="mb-6 text-sm text-neutral-500">14 dias grátis, sem cartão de crédito.</p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input
          className="rounded border px-3 py-2"
          placeholder="Nome do estabelecimento"
          value={nomeEstabelecimento}
          onChange={(e) => setNomeEstabelecimento(e.target.value)}
          required
        />
        <input
          className="rounded border px-3 py-2"
          placeholder="Seu nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          required
        />
        <input
          className="rounded border px-3 py-2"
          type="email"
          placeholder="E-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          className="rounded border px-3 py-2"
          type="password"
          placeholder="Senha"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          minLength={6}
          required
        />

        {erro && <p className="text-sm text-red-600">{erro}</p>}

        <button
          type="submit"
          disabled={carregando}
          className="mt-2 rounded bg-black px-3 py-2 text-white disabled:opacity-50"
        >
          {carregando ? "Criando..." : "Criar minha conta"}
        </button>
      </form>

      <p className="mt-4 text-sm text-neutral-500">
        Já tem conta? <a href="/login" className="underline">Entrar</a>
      </p>
    </main>
  );
}

function traduzErro(code?: string) {
  switch (code) {
    case "auth/email-already-in-use":
      return "Este e-mail já está cadastrado.";
    case "auth/weak-password":
      return "A senha precisa ter pelo menos 6 caracteres.";
    case "auth/invalid-email":
      return "E-mail inválido.";
    default:
      return null;
  }
}
