import { defineEventHandler, getCookie } from "h3";
import session from "~/models/session";
import { comErrosDeNegocio } from "../../utils/http";
import { NOME_COOKIE_SESSAO, clearSessionCookie } from "../../utils/sessao";

// Rota pública e idempotente: encerra a sessão se houver e sempre limpa o cookie
export default defineEventHandler(async (event) => {
  const token = getCookie(event, NOME_COOKIE_SESSAO);
  if (token) await comErrosDeNegocio(() => session.expireByToken(token));
  clearSessionCookie(event);
  return { mensagem: "Até logo!" };
});
