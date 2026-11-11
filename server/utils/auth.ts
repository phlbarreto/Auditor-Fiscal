import { createError, getCookie, type H3Event } from "h3";
import session from "~/models/session";
import { UnauthorizedError } from "~/infra/errors";
import type { AuthContext } from "./http";
import {
  NOME_COOKIE_SESSAO,
  clearSessionCookie,
  setSessionCookie,
} from "./sessao";

// Rotas de /api que não exigem sessão (método + caminho exato)
export const ROTAS_PUBLICAS = [
  { method: "POST", path: "/api/v1/login" },
  // Logout é idempotente: sem sessão válida, só limpa o cookie
  { method: "DELETE", path: "/api/v1/logout" },
];

// Tudo em /api/ exige sessão, exceto ROTAS_PUBLICAS. O caminho é
// decodificado e comparado em minúsculas para que variações de escrita não
// escapem da checagem (na dúvida, exige sessão)
export function exigeSessao(method: string, pathname: string): boolean {
  let caminho: string;
  try {
    caminho = decodeURIComponent(pathname).toLowerCase();
  } catch {
    return true;
  }
  if (!caminho.startsWith("/api/")) return false;
  return !ROTAS_PUBLICAS.some(
    (rota) => rota.method === method.toUpperCase() && rota.path === caminho,
  );
}

// Cookie de sessão válido: devolve o contexto do usuário e renova a sessão
// (e o cookie) quando o banco renovou a expiração
export async function autenticar(event: H3Event): Promise<AuthContext> {
  const token = getCookie(event, NOME_COOKIE_SESSAO);
  if (!token) {
    throw createError({ statusCode: 401, message: "Não autenticado" });
  }

  try {
    const sessao = await session.findOneValidAndRenew(token);
    if (sessao.renovada) setSessionCookie(event, token);
    return {
      userId: sessao.user_id,
      sessionId: sessao.id,
      features: sessao.features ?? [],
    };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      clearSessionCookie(event);
      throw createError({
        statusCode: 401,
        message: "Sessão expirada ou encerrada: entre novamente",
      });
    }
    throw error;
  }
}
