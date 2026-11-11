import { query } from "~/infra/database";
import { NotFoundError } from "~/infra/errors";
import type { TabelaVigente, VersaoNcm } from "~/utils/ncm";

export interface VersaoAtiva extends VersaoNcm {
  id: string;
  importadaEm: Date;
}

// Os ~10,5 mil códigos de 8 dígitos ficam em memória por versão: a versão
// ativa é conferida a cada chamada (consulta barata) e a tabela só é
// recarregada quando outra versão for importada
let cache: { versaoId: string; tabela: TabelaVigente } | null = null;

async function versaoAtiva(): Promise<VersaoAtiva> {
  const result = await query(
    `SELECT id, vigencia, ato, importada_em FROM ncm_versoes WHERE ativa LIMIT 1`,
    [],
  );
  if (result.rowCount === 0) {
    throw new NotFoundError({
      message: "A Tabela NCM oficial ainda não foi importada.",
      action: "Rode `npm run ncm:importar` com a tabela vigente do Siscomex.",
    });
  }
  const { id, vigencia, ato, importada_em } = result.rows[0];
  return { id, vigencia, ato, importadaEm: importada_em };
}

// Códigos de 8 dígitos vigentes hoje → caminho completo
async function tabelaVigente(versaoId: string): Promise<TabelaVigente> {
  if (cache?.versaoId === versaoId) return cache.tabela;

  const result = await query(
    `SELECT codigo, caminho FROM ncm
     WHERE versao_id = $1 AND nivel = 8
       AND data_inicio <= CURRENT_DATE AND data_fim >= CURRENT_DATE`,
    [versaoId],
  );
  const tabela = new Map<string, string>(
    result.rows.map((r: { codigo: string; caminho: string }) => [r.codigo, r.caminho]),
  );
  cache = { versaoId, tabela };
  return tabela;
}

async function carregar() {
  const versao = await versaoAtiva();
  const tabela = await tabelaVigente(versao.id);
  return { versao, tabela };
}

function limparCache() {
  cache = null;
}

const ncm = {
  carregar,
  limparCache,
};

export default ncm;
