import { defineEventHandler, getRequestURL } from "h3";
import { autenticar, exigeSessao } from "../utils/auth";
import { comErrosDeNegocio } from "../utils/http";

// Toda rota em /api/ exige sessão válida (exceto as públicas de utils/auth).
// A sessão é renovada a cada requisição (no máximo 1 escrita por minuto) e
// as permissões do usuário ficam em event.context.auth
export default defineEventHandler(async (event) => {
  const { pathname } = getRequestURL(event);
  if (!exigeSessao(event.method, pathname)) return;

  event.context.auth = await comErrosDeNegocio(() => autenticar(event));
});
