import { NextResponse, type NextRequest } from "next/server";

// O middleware roda em Edge runtime, onde o Firebase Admin SDK não
// funciona — então aqui só checamos SE existe cookie de sessão, sem
// verificar assinatura/expiração. A verificação de verdade (via Admin
// SDK, em runtime Node.js) acontece em getSession(), chamado por todo
// Server Component e Server Action do dashboard. Este middleware é só
// uma camada de UX (evita piscar tela protegida antes do redirect real).
export function middleware(request: NextRequest) {
  const temSessao = request.cookies.has("session");

  const rotasProtegidas = [
    "/agenda",
    "/relatorio",
    "/profissionais",
    "/servicos",
    "/clientes",
    "/pacotes",
    "/financeiro",
    "/configuracoes",
    "/assinatura",
  ];

  const ehRotaProtegida = rotasProtegidas.some((r) => request.nextUrl.pathname.startsWith(r));

  if (ehRotaProtegida && !temSessao) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
