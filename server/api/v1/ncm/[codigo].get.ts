import { createError, defineEventHandler, getRouterParam } from "h3";
import ncm from "~/models/ncm";
import { PERMISSOES } from "~/utils/constants";
import { codigoNcmSchema } from "../../../schemas/ncm";
import { comErrosDeNegocio, exigirPermissao, validar } from "../../../utils/http";

// Confere um NCM digitado na revisão manual: existe e está vigente?
export default defineEventHandler(async (event) => {
  exigirPermissao(event, PERMISSOES.fiscal);
  const codigo = validar(codigoNcmSchema, getRouterParam(event, "codigo"));

  const { tabela } = await comErrosDeNegocio(() => ncm.carregar());
  const caminho = tabela.get(codigo);
  if (!caminho) {
    throw createError({
      statusCode: 404,
      message: "NCM inexistente ou fora de vigência na Tabela NCM oficial",
    });
  }
  return { codigo, caminho };
});
