import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebase/admin";

const CINCO_DIAS_MS = 5 * 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  const { idToken } = await request.json();
  if (!idToken) return NextResponse.json({ error: "idToken ausente." }, { status: 400 });

  try {
    // Verifica o token antes de confiar nele para emitir o cookie de sessão.
    await adminAuth.verifyIdToken(idToken);

    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: CINCO_DIAS_MS,
    });

    const response = NextResponse.json({ ok: true });
    response.cookies.set("session", sessionCookie, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: CINCO_DIAS_MS / 1000,
      path: "/",
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Token inválido." }, { status: 401 });
  }
}
