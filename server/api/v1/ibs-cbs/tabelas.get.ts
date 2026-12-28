import { defineEventHandler } from "h3";
import ibscbs from "~/models/ibscbs";
import { PERMISSOES } from "~/utils/constants";
import { comErrosDeNegocio, exigirPermissao } from "../../../utils/http";

// Tabela cClassTrib e os itens dos anexos de bens da LC 214, nas versões
// ativas. A classificação roda no navegador (utils/ibscbs.ts)
export default defineEventHandler(async (event) => {
  exigirPermissao(event, PERMISSOES.fiscal);
  return comErrosDeNegocio(() => ibscbs.carregar());
});
