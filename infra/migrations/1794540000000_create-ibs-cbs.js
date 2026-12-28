// Classificação do IBS e da CBS (reforma tributária):
// - cclasstrib: tabela de Classificação Tributária do Portal da NF-e
//   (`npm run cclasstrib:importar`), uma versão ativa por vez;
// - lc214_itens: itens dos anexos de bens da LC 214/2025 com os NCMs
//   (`npm run lc214:importar`), uma versão ativa por vez;
// - nfe_itens ganha o CST e o cClassTrib que o fornecedor informou.
exports.up = (pgm) => {
  const versoes = (tabela, extras) =>
    pgm.createTable(tabela, {
      id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
      ...extras,
      arquivo: { type: "varchar(255)", notNull: true },
      // sha256 do arquivo: o mesmo arquivo não é importado duas vezes
      hash: { type: "char(64)", notNull: true, unique: true },
      total: { type: "integer", notNull: true },
      ativa: { type: "boolean", notNull: true, default: false },
      importada_em: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("timezone('utc', now())"),
      },
    });

  versoes("cclasstrib_versoes", {
    // "1.71" (do nome do arquivo) e a data da aba ("2026-09-01")
    versao: { type: "varchar(20)", notNull: true },
    publicacao: { type: "varchar(20)" },
  });
  pgm.createIndex("cclasstrib_versoes", "ativa", {
    unique: true,
    where: "ativa",
    name: "cclasstrib_versoes_uma_ativa",
  });

  pgm.createTable("cclasstrib", {
    versao_id: {
      type: "uuid",
      notNull: true,
      references: '"cclasstrib_versoes"',
      onDelete: "CASCADE",
    },
    codigo: { type: "char(6)", notNull: true },
    cst: { type: "char(3)", notNull: true },
    nome: { type: "text", notNull: true },
    descricao: { type: "text" },
    lc: { type: "text" },
    tipo_aliquota: { type: "varchar(60)" },
    p_red_ibs: { type: "numeric(5,2)", notNull: true },
    p_red_cbs: { type: "numeric(5,2)", notNull: true },
    // número do anexo da LC 214 (1 a 16) ou null
    anexo: { type: "smallint" },
    nfe: { type: "boolean", notNull: true },
    nfce: { type: "boolean", notNull: true },
    inicio_vigencia: { type: "date" },
    fim_vigencia: { type: "date" },
  });
  pgm.addConstraint("cclasstrib", "cclasstrib_pkey", { primaryKey: ["versao_id", "codigo"] });

  versoes("lc214_versoes", {});
  pgm.createIndex("lc214_versoes", "ativa", {
    unique: true,
    where: "ativa",
    name: "lc214_versoes_uma_ativa",
  });

  pgm.createTable("lc214_itens", {
    versao_id: {
      type: "uuid",
      notNull: true,
      references: '"lc214_versoes"',
      onDelete: "CASCADE",
    },
    anexo: { type: "smallint", notNull: true },
    item: { type: "varchar(20)", notNull: true },
    ordem: { type: "integer", notNull: true },
    titulo_anexo: { type: "text", notNull: true },
    // item-título dos subitens ("Aparelhos de eletrodiagnóstico")
    grupo: { type: "text" },
    descricao: { type: "text", notNull: true },
    ncm_texto: { type: "text" },
    // prefixos de 2 a 8 dígitos; exceções citadas no próprio item
    ncms: { type: "varchar(8)[]", notNull: true, default: "{}" },
    excecoes: { type: "varchar(8)[]", notNull: true, default: "{}" },
    // anexo de finalidade (uso do produto) ou palavras do item que estreitam o NCM
    finalidade: { type: "text" },
    restricao: { type: "text[]", notNull: true, default: "{}" },
  });
  pgm.addConstraint("lc214_itens", "lc214_itens_pkey", {
    primaryKey: ["versao_id", "anexo", "item"],
  });

  pgm.addColumns("nfe_itens", {
    cst_ibs_cbs: { type: "char(3)" },
    cclasstrib: { type: "char(6)" },
  });
};

exports.down = false;
