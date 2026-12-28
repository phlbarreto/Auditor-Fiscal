import { createError, isError, type H3Event } from "h3";
import { z } from "zod";
import {
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "~/infra/errors";

export interface AuthContext {
  userId: string;
  sessionId: string;
  features: string[];
}

declare module "h3" {
  interface H3EventContext {
    auth?: AuthContext;
  }
}

// Usuário logado (preenchido pelo middleware auth a partir do cookie de sessão)
export function usuarioLogado(event: H3Event): AuthContext {
  const auth = event.context.auth;
  if (!auth) {
    throw createError({ statusCode: 401, message: "Não autenticado" });
  }
  return auth;
}

// Exige ao menos uma das permissões (coluna users.features, conferida no
// banco a cada requisição pelo middleware)
export function exigirPermissao(
  event: H3Event,
  ...permissoes: string[]
): AuthContext {
  const auth = usuarioLogado(event);
  if (!permissoes.some((p) => auth.features.includes(p))) {
    throw createError({ statusCode: 403, message: "Acesso negado" });
  }
  return auth;
}

export function validar<T extends z.ZodType>(
  schema: T,
  dados: unknown,
): z.output<T> {
  const resultado = schema.safeParse(dados);
  if (!resultado.success) {
    throw createError({
      statusCode: 400,
      message: "Dados inválidos",
      data: { erros: z.prettifyError(resultado.error) },
    });
  }
  return resultado.data;
}

// Executa a ação traduzindo os erros de infra/errors para o status HTTP
// correspondente. Erro do h3 (createError) passa direto; qualquer outro vira
// 500 sem expor detalhes internos
export async function comErrosDeNegocio<T>(acao: () => Promise<T>): Promise<T> {
  try {
    return await acao();
  } catch (error) {
    if (
      error instanceof ValidationError ||
      error instanceof UnauthorizedError ||
      error instanceof NotFoundError
    ) {
      throw createError({
        statusCode: error.statusCode,
        message: error.message,
        data: { action: error.action },
      });
    }
    if (isError(error)) throw error;

    console.error("Erro inesperado:", error);
    throw createError({
      statusCode: 500,
      message: "Um erro interno inesperado aconteceu.",
      data: { action: "Entre em contato com o suporte." },
    });
  }
}
