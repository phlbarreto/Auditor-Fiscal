import { defineEventHandler } from "h3";
import st from "~/models/st";
import { PERMISSOES } from "~/utils/constants";
import { comErrosDeNegocio, exigirPermissao } from "../../../utils/http";

// Versão ativa do Anexo 1 de ST (BA) e os itens com NCM. A comparação com os
// produtos roda no navegador (utils/st.ts)
export default defineEventHandler(async (event) => {
  exigirPermissao(event, PERMISSOES.fiscal);
  const { versao, itens } = await comErrosDeNegocio(() => st.carregar("BA"));
  return {
    versao: {
      uf: versao.uf,
      vigencia: versao.vigencia,
      ato: versao.ato,
      foraDaComparacao: versao.foraDaComparacao,
    },
    itens,
  };
});
