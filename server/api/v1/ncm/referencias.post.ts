import { defineEventHandler, readBody } from "h3";
import ncm from "~/models/ncm";
import nfe from "~/models/nfe";
import { PERMISSOES } from "~/utils/constants";
import { buscarReferencia, montarIndice } from "~/utils/fornecedores";
import { referenciasSchema } from "../../../schemas/ncm";
import { comErrosDeNegocio, exigirPermissao, validar } from "../../../utils/http";

// NCM de referência dos fornecedores (NF-e de entrada) para cada produto, na
// ordem enviada. Traz a descrição oficial do NCM do fornecedor e se ele existe
// na tabela vigente (fornecedor também erra)
export default defineEventHandler(async (event) => {
  exigirPermissao(event, PERMISSOES.fiscal);
  const { produtos } = validar(referenciasSchema, await readBody(event));

  const [{ tabela }, itens] = await comErrosDeNegocio(() =>
    Promise.all([ncm.carregar(), nfe.itensAgrupados()]),
  );

  const base = {
    produtos: itens.length,
    fornecedores: new Set(itens.map((i) => i.fornecedorDocumento)).size,
  };
  if (!itens.length) return { base, referencias: produtos.map(() => null) };

  const indice = montarIndice(
    itens,
    produtos.map((p) => p.nome),
  );
  return {
    base,
    referencias: produtos.map((p) => {
      const r = buscarReferencia(indice, p);
      if (!r) return null;
      const caminho = tabela.get(r.ncm) ?? null;
      return { ...r, caminho, vigente: caminho !== null };
    }),
  };
});
