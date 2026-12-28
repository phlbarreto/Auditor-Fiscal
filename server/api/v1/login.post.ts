import { createError, defineEventHandler, getCookie, readBody } from "h3";
import { UnauthorizedError } from "~/infra/errors";
import authentication from "~/models/authentication";
import session from "~/models/session";
import { loginSchema } from "../../schemas/usuario";
import { comErrosDeNegocio, validar } from "../../utils/http";
import { NOME_COOKIE_SESSAO, setSessionCookie } from "../../utils/sessao";

// Rota pública (ROTAS_PUBLICAS em utils/auth)
export default defineEventHandler(async (event) => {
  const credenciais = validar(loginSchema, await readBody(event));

  return comErrosDeNegocio(async () => {
    let usuario;
    try {
      usuario = await authentication.getAuthenticatedUser(credenciais);
    } catch (error) {
      // Mesma resposta para email ou senha errados (não revela qual falhou)
      if (error instanceof UnauthorizedError) {
        throw createError({
          statusCode: 401,
          message: "Dados não conferem",
          data: { action: "Verifique se o email e senha estão corretos" },
        });
      }
      throw error;
    }

    // Login com uma sessão anterior no navegador: encerra a antiga
    const tokenAnterior = getCookie(event, NOME_COOKIE_SESSAO);
    if (tokenAnterior) await session.expireByToken(tokenAnterior);

    const novaSessao = await session.create(usuario.id);
    setSessionCookie(event, novaSessao.token);
    return { mensagem: "Usuário autenticado com sucesso!" };
  });
});
