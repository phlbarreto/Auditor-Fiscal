import { defineEventHandler, readBody } from "h3";
import ncm from "~/models/ncm";
import { PERMISSOES } from "~/utils/constants";
import { classificarNcm } from "~/utils/ncm";
import { validarNcmSchema } from "../../../schemas/ncm";
import { comErrosDeNegocio, exigirPermissao, validar } from "../../../utils/http";

// Compara os NCMs com a Tabela NCM oficial vigente. A resposta segue a ordem
// dos produtos enviados e informa qual versão da tabela foi usada
export default defineEventHandler(async (event) => {
  exigirPermissao(event, PERMISSOES.fiscal);
  const { produtos } = validar(validarNcmSchema, await readBody(event));

  const { versao, tabela } = await comErrosDeNegocio(() => ncm.carregar());

  return {
    versao: { vigencia: versao.vigencia, ato: versao.ato },
    resultados: produtos.map((p) => classificarNcm(p.ncm, tabela)),
  };
});
