import { defineEventHandler } from "h3";
import nfe from "~/models/nfe";
import { PERMISSOES } from "~/utils/constants";
import { comErrosDeNegocio, exigirPermissao } from "../../../utils/http";

// O que já está na base de produtos de fornecedores
export default defineEventHandler(async (event) => {
  exigirPermissao(event, PERMISSOES.fiscal);
  return comErrosDeNegocio(() => nfe.resumo());
});
