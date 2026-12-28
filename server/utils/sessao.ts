import { deleteCookie, setCookie, type H3Event } from "h3";
import session from "~/models/session";

export const NOME_COOKIE_SESSAO = "session_id";

// Cookie acompanha a sessão: 12h, renovado junto com ela
export function setSessionCookie(event: H3Event, sessionToken: string) {
  setCookie(event, NOME_COOKIE_SESSAO, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: session.EXPIRATION_IN_MILLISECONDS / 1000,
  });
}

export function clearSessionCookie(event: H3Event) {
  deleteCookie(event, NOME_COOKIE_SESSAO, { path: "/" });
}
