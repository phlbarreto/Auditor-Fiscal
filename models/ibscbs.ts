import { query } from "~/infra/database";
import { NotFoundError } from "~/infra/errors";
import type { ClassTrib, ItemLc214, VersoesIbsCbs } from "~/utils/ibscbs";

// Tabela cClassTrib e itens dos anexos da LC 214 das versões ativas, em
// memória enquanto as versões não mudarem
let cache: { chave: string; tabela: ClassTrib[]; itens: ItemLc214[] } | null = null;

async function versoesAtivas() {
  const result = await query(
    `SELECT c.id AS cclasstrib_id, c.versao, c.publicacao,
            l.id AS lc214_id, l.arquivo, l.importada_em
     FROM (SELECT 1) x
     LEFT JOIN cclasstrib_versoes c ON c.ativa
     LEFT JOIN lc214_versoes l ON l.ativa`,
    [],
  );
  const r = result.rows[0] ?? {};
  if (!r.cclasstrib_id) {
    throw new NotFoundError({
      message: "A tabela cClassTrib ainda não foi importada.",
      action: "Rode `npm run cclasstrib:importar` com a planilha do Portal da NF-e.",
    });
  }
  if (!r.lc214_id) {
    throw new NotFoundError({
      message: "Os anexos da LC 214/2025 ainda não foram importados.",
      action: "Rode `npm run lc214:importar` com o texto compilado do Planalto (assets/lcp214.htm).",
    });
  }
  return {
    chave: `${r.cclasstrib_id}:${r.lc214_id}`,
    ids: { cclasstrib: r.cclasstrib_id, lc214: r.lc214_id },
    versoes: {
      cclasstrib: { versao: r.versao, publicacao: r.publicacao },
      lc214: { arquivo: r.arquivo, importadaEm: new Date(r.importada_em).toISOString() },
    } satisfies VersoesIbsCbs,
  };
}

async function carregar() {
  const { chave, ids, versoes } = await versoesAtivas();
  if (cache?.chave !== chave) {
    const [tabela, itens] = await Promise.all([
      query(
        `SELECT codigo, cst, nome, p_red_ibs, p_red_cbs, anexo, nfe, nfce
         FROM cclasstrib WHERE versao_id = $1 ORDER BY codigo`,
        [ids.cclasstrib],
      ),
      query(
        `SELECT anexo, item, titulo_anexo, grupo, descricao, ncms, excecoes, finalidade, restricao
         FROM lc214_itens WHERE versao_id = $1 ORDER BY ordem`,
        [ids.lc214],
      ),
    ]);
    cache = {
      chave,
      tabela: tabela.rows.map((r: any) => ({
        codigo: r.codigo,
        cst: r.cst,
        nome: r.nome,
        pRedIbs: Number(r.p_red_ibs),
        pRedCbs: Number(r.p_red_cbs),
        anexo: r.anexo,
        nfe: r.nfe,
        nfce: r.nfce,
      })),
      itens: itens.rows.map((r: any) => ({
        anexo: r.anexo,
        item: r.item,
        tituloAnexo: r.titulo_anexo,
        grupo: r.grupo,
        descricao: r.descricao,
        ncms: r.ncms,
        excecoes: r.excecoes,
        finalidade: r.finalidade,
        restricao: r.restricao,
      })),
    };
  }
  return { versoes, tabela: cache.tabela, itens: cache.itens };
}

function limparCache() {
  cache = null;
}

const ibscbs = {
  carregar,
  limparCache,
};

export default ibscbs;
