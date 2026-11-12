import { defineEventHandler, readBody } from "h3";
import nfe from "~/models/nfe";
import { PERMISSOES } from "~/utils/constants";
import { importarNfeSchema } from "../../../schemas/nfe";
import { comErrosDeNegocio, exigirPermissao, validar } from "../../../utils/http";

// Grava as NF-e de entrada (já lidas no navegador) na base de produtos de
// fornecedores. Idempotente pela chave de acesso
export default defineEventHandler(async (event) => {
  const { userId } = exigirPermissao(event, PERMISSOES.fiscal);
  const { notas } = validar(importarNfeSchema, await readBody(event));

  return comErrosDeNegocio(() => nfe.salvar(notas, userId));
});
