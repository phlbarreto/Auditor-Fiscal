import { query } from "~/infra/database";
import type { NotaValidada } from "~/server/schemas/nfe";
import type { ItemFornecedor } from "~/utils/fornecedores";

export interface ResultadoImportacao {
  novas: number;
  existentes: number;
  itens: number;
  // itens de notas já gravadas que ganharam o CST/cClassTrib do IBS/CBS
  atualizados: number;
}

export interface ResumoBase {
  notas: number;
  itens: number;
  fornecedores: number;
  clientes: number;
  ncms: number;
  primeiraEmissao: Date | null;
  ultimaEmissao: Date | null;
}

// Grava as notas e os itens num único comando (atômico). A chave de acesso é
// a identidade da nota: reimportar o mesmo XML não duplica nada, e os itens
// só entram para as notas que acabaram de ser criadas. Itens de notas já
// gravadas antes da leitura do grupo IBSCBS ganham o CST e o cClassTrib
async function salvar(notas: NotaValidada[], usuarioId: string): Promise<ResultadoImportacao> {
  const itens = notas.flatMap((n) => n.itens.map((i) => ({ chave: n.chave, ...i })));
  const coluna = <T, R>(lista: T[], f: (x: T) => R) => lista.map(f);

  const result = await query(
    `WITH novas AS (
       INSERT INTO nfe_notas (
         chave, serie, numero, emissao, tipo,
         emitente_documento, emitente_nome, emitente_uf,
         destinatario_documento, destinatario_nome, destinatario_uf,
         importado_por
       )
       SELECT n.*, $12::uuid
       FROM unnest(
         $1::text[], $2::int[], $3::int[], $4::timestamptz[], $5::smallint[],
         $6::text[], $7::text[], $8::text[], $9::text[], $10::text[], $11::text[]
       ) AS n
       ON CONFLICT (chave) DO NOTHING
       RETURNING chave
     ),
     itens AS (
       INSERT INTO nfe_itens (
         chave, n_item, codigo, gtin, gtin_trib, descricao, ncm, cest,
         extipi, cfop, unidade, origem, cst_icms, cst_ibs_cbs, cclasstrib
       )
       SELECT i.*
       FROM unnest(
         $13::text[], $14::smallint[], $15::text[], $16::text[], $17::text[],
         $18::text[], $19::text[], $20::text[], $21::text[], $22::text[],
         $23::text[], $24::text[], $25::text[], $26::text[], $27::text[]
       ) AS i(chave, n_item, codigo, gtin, gtin_trib, descricao, ncm, cest,
              extipi, cfop, unidade, origem, cst_icms, cst_ibs_cbs, cclasstrib)
       WHERE i.chave IN (SELECT chave FROM novas)
       RETURNING 1
     ),
     atualizados AS (
       UPDATE nfe_itens t
       SET cst_ibs_cbs = v.cst_ibs_cbs, cclasstrib = v.cclasstrib
       FROM unnest($13::text[], $14::smallint[], $26::text[], $27::text[])
         AS v(chave, n_item, cst_ibs_cbs, cclasstrib)
       WHERE t.chave = v.chave AND t.n_item = v.n_item
         AND t.cclasstrib IS NULL AND v.cclasstrib IS NOT NULL
         AND v.chave NOT IN (SELECT chave FROM novas)
       RETURNING 1
     )
     SELECT (SELECT count(*) FROM novas)::int AS novas,
            (SELECT count(*) FROM itens)::int AS itens,
            (SELECT count(*) FROM atualizados)::int AS atualizados`,
    [
      coluna(notas, (n) => n.chave),
      coluna(notas, (n) => n.serie),
      coluna(notas, (n) => n.numero),
      coluna(notas, (n) => n.emissao),
      coluna(notas, (n) => n.tipo),
      coluna(notas, (n) => n.emitente.documento),
      coluna(notas, (n) => n.emitente.nome),
      coluna(notas, (n) => n.emitente.uf),
      coluna(notas, (n) => n.destinatario.documento),
      coluna(notas, (n) => n.destinatario.nome),
      coluna(notas, (n) => n.destinatario.uf),
      usuarioId,
      coluna(itens, (i) => i.chave),
      coluna(itens, (i) => i.nItem),
      coluna(itens, (i) => i.codigo),
      coluna(itens, (i) => i.gtin),
      coluna(itens, (i) => i.gtinTrib),
      coluna(itens, (i) => i.descricao),
      coluna(itens, (i) => i.ncm),
      coluna(itens, (i) => i.cest),
      coluna(itens, (i) => i.extipi),
      coluna(itens, (i) => i.cfop),
      coluna(itens, (i) => i.unidade),
      coluna(itens, (i) => i.origem),
      coluna(itens, (i) => i.cstIcms),
      coluna(itens, (i) => i.cstIbsCbs ?? null),
      coluna(itens, (i) => i.cClassTrib ?? null),
    ],
  );

  const { novas, itens: itensGravados, atualizados } = result.rows[0];
  // Chaves repetidas no mesmo envio contam uma vez
  const distintas = new Set(notas.map((n) => n.chave)).size;
  return { novas, existentes: distintas - novas, itens: itensGravados, atualizados };
}

async function resumo(): Promise<ResumoBase> {
  const result = await query(
    `SELECT
       (SELECT count(*) FROM nfe_notas)::int AS notas,
       (SELECT count(*) FROM nfe_itens)::int AS itens,
       (SELECT count(DISTINCT emitente_documento) FROM nfe_notas)::int AS fornecedores,
       (SELECT count(DISTINCT destinatario_documento) FROM nfe_notas)::int AS clientes,
       (SELECT count(DISTINCT ncm) FROM nfe_itens)::int AS ncms,
       (SELECT min(emissao) FROM nfe_notas) AS primeira_emissao,
       (SELECT max(emissao) FROM nfe_notas) AS ultima_emissao`,
    [],
  );
  const r = result.rows[0];
  return {
    notas: r.notas,
    itens: r.itens,
    fornecedores: r.fornecedores,
    clientes: r.clientes,
    ncms: r.ncms,
    primeiraEmissao: r.primeira_emissao,
    ultimaEmissao: r.ultima_emissao,
  };
}

// Produtos dos fornecedores agrupados por (fornecedor, código, NCM), com a
// descrição mais recente e quantas notas confirmam o NCM
async function itensAgrupados(): Promise<ItemFornecedor[]> {
  const result = await query(
    `SELECT n.emitente_documento AS fornecedor_documento,
            (array_agg(n.emitente_nome ORDER BY n.emissao DESC))[1] AS fornecedor_nome,
            i.codigo,
            i.ncm,
            (array_agg(i.descricao ORDER BY n.emissao DESC))[1] AS descricao,
            count(DISTINCT i.chave)::int AS notas,
            (array_agg(n.numero ORDER BY n.emissao DESC))[1] AS ultima_nota,
            max(n.emissao) AS ultima_emissao,
            (array_agg(i.cst_ibs_cbs ORDER BY n.emissao DESC)
               FILTER (WHERE i.cclasstrib IS NOT NULL))[1] AS cst_ibs_cbs,
            (array_agg(i.cclasstrib ORDER BY n.emissao DESC)
               FILTER (WHERE i.cclasstrib IS NOT NULL))[1] AS cclasstrib
     FROM nfe_itens i
     JOIN nfe_notas n USING (chave)
     GROUP BY n.emitente_documento, i.codigo, i.ncm`,
    [],
  );
  return result.rows.map((r: any) => ({
    fornecedorDocumento: r.fornecedor_documento,
    fornecedorNome: r.fornecedor_nome,
    codigo: r.codigo,
    descricao: r.descricao,
    ncm: r.ncm,
    notas: r.notas,
    ultimaNota: r.ultima_nota,
    ultimaEmissao: new Date(r.ultima_emissao).toISOString(),
    cstIbsCbs: r.cst_ibs_cbs ?? null,
    cClassTrib: r.cclasstrib ?? null,
  }));
}

const nfe = {
  salvar,
  resumo,
  itensAgrupados,
};

export default nfe;
