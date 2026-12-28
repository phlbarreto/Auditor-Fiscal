import type { Produto, ProdutoCorrigidoNcm } from "~/interface/produto";
import { findBestMatch } from "string-similarity";

export const corrigirProduto = (
  produto: Produto,
  bancoDeDados: ProdutoCorrigidoNcm[],
) => {
  const produtoComparado: any = {
    ...produto,
  };

  const descricao = String(produto.descricao || "sem descricao")
    .toLowerCase()
    .trim();

  const ncmAtual = produto.ncm?.toString().trim();

  const candidatos = bancoDeDados.filter(
    (p) => p.ncm && String(p.descricao).toLowerCase().trim(),
  );

  let corrigido = false;

  if (candidatos.length === 0) {
    produtoComparado.origemNcm = "NCM não encontrado no banco de dados";
    return { produtoComparado, corrigido };
  }

  const descricoes = candidatos.map((p) =>
    String(p.descricao).toLowerCase().trim(),
  );

  const resultado = findBestMatch(descricao, descricoes);

  if (resultado.bestMatch.rating < 0.4) {
    produtoComparado.origemNcm = "Sem correspondência com confiança mínima";
    produtoComparado.semMatch = true;
    return { produtoComparado, corrigido };
  }

  const melhorIndice = resultado.bestMatchIndex;
  const produtoSimilar = candidatos[melhorIndice];
  const ncmSugerido = produtoSimilar.ncm;

  if (ncmAtual) {
    if (ncmAtual === ncmSugerido.toString()) {
      produtoComparado.ncm = ncmAtual;
      produtoComparado.origemNcm = `NCM Correto! (NCM: ${ncmAtual})`;
      return { produtoComparado, corrigido };
    }

    if (resultado.bestMatch.rating > 0.45) {
      produtoComparado.ncm = ncmSugerido.toString();
      produtoComparado.origemNcm = `Corrigido: NCM anterior ${ncmAtual} => NCM: ${ncmSugerido} com base em ${produtoSimilar.descricao}`;
      produtoComparado.rating = resultado.bestMatch.rating;
      corrigido = true;
      return { produtoComparado, corrigido };
    }

    produtoComparado.origemNcm = `Não alterado (NCM: ${ncmAtual})`;
    return { produtoComparado, corrigido };
  }

  produtoComparado.ncm = ncmSugerido.toString();
  produtoComparado.origemNcm = `Sugerido (NCM: ${ncmSugerido}) com base em ${produtoSimilar.descricao}`;
  produtoComparado.rating = resultado.bestMatch.rating;
  corrigido = true;
  return { produtoComparado, corrigido };
};
