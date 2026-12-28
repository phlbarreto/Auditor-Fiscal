import { query } from "~/infra/database";
import { NotFoundError } from "~/infra/errors";
import type { ItemAnexo, VersaoAnexo } from "~/utils/st";

export interface VersaoAnexoAtiva extends VersaoAnexo {
  id: string;
  importadaEm: Date;
}

// Os itens do anexo (~330) ficam em memória por versão: a versão ativa é
// conferida a cada chamada e os itens só são recarregados quando outra versão
// for importada
let cache: { versaoId: string; itens: ItemAnexo[] } | null = null;

async function versaoAtiva(uf: string): Promise<VersaoAnexoAtiva> {
  const result = await query(
    `SELECT id, uf, vigencia, ato, fora_da_comparacao, importada_em
     FROM st_anexo_versoes WHERE uf = $1 AND ativa LIMIT 1`,
    [uf],
  );
  if (result.rowCount === 0) {
    throw new NotFoundError({
      message: `O Anexo 1 de substituição tributária (${uf}) ainda não foi importado.`,
      action: "Rode `npm run st:importar` com o PDF vigente do Anexo 1 do RICMS/BA.",
    });
  }
  const r = result.rows[0];
  return {
    id: r.id,
    uf: r.uf,
    vigencia: r.vigencia,
    ato: r.ato,
    foraDaComparacao: r.fora_da_comparacao,
    importadaEm: r.importada_em,
  };
}

// Só os itens vigentes com NCM entram na comparação
async function itensDaVersao(versaoId: string): Promise<ItemAnexo[]> {
  if (cache?.versaoId === versaoId) return cache.itens;

  const result = await query(
    `SELECT item, segmento, cest, ncm_texto, ncms, descricao, restricao, acordos,
            mva_ajustada, mva_original
     FROM st_anexo_itens
     WHERE versao_id = $1 AND NOT revogado AND cardinality(ncms) > 0
     ORDER BY ordem`,
    [versaoId],
  );
  const itens: ItemAnexo[] = result.rows.map((r: any) => ({
    item: r.item,
    segmento: r.segmento,
    cest: r.cest,
    ncmTexto: r.ncm_texto,
    ncms: r.ncms,
    descricao: r.descricao,
    restricao: r.restricao,
    acordos: r.acordos,
    mvaAjustada: r.mva_ajustada,
    mvaOriginal: r.mva_original,
  }));
  cache = { versaoId, itens };
  return itens;
}

async function carregar(uf = "BA") {
  const versao = await versaoAtiva(uf);
  const itens = await itensDaVersao(versao.id);
  return { versao, itens };
}

function limparCache() {
  cache = null;
}

const st = {
  carregar,
  limparCache,
};

export default st;
