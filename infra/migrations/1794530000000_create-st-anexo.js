// Anexo 1 do RICMS/BA (mercadorias sujeitas à substituição tributária),
// carregado por `npm run st:importar` a partir do PDF da SEFAZ-BA. Cada
// importação é uma versão; só uma fica ativa por UF e é a usada no
// /corrigir-icms. As anteriores ficam para auditoria.
exports.up = (pgm) => {
  pgm.createTable("st_anexo_versoes", {
    id: {
      type: "uuid",
      primaryKey: true,
      default: pgm.func("gen_random_uuid()"),
    },
    uf: { type: "char(2)", notNull: true },
    // Ex.: "REDAÇÃO VIGENTE ANO 2026, A PARTIR DE 01/01/2026"
    vigencia: { type: "varchar(200)", notNull: true },
    // "Modificações promovidas pelos: Decretos nºs 24.540/26, ..."
    ato: { type: "text", notNull: true },
    arquivo: { type: "varchar(255)", notNull: true },
    // sha256 do PDF: a mesma publicação não é importada duas vezes
    hash: { type: "char(64)", notNull: true },
    total: { type: "integer", notNull: true },
    // Remissões a outros anexos, fora da comparação (autopeças, porta a porta)
    fora_da_comparacao: { type: "text[]", notNull: true, default: "{}" },
    ativa: { type: "boolean", notNull: true, default: false },
    importada_em: {
      type: "timestamptz",
      notNull: true,
      default: pgm.func("timezone('utc', now())"),
    },
  });

  pgm.addConstraint("st_anexo_versoes", "st_anexo_versoes_uf_hash_key", {
    unique: ["uf", "hash"],
  });
  // No máximo uma versão ativa por UF
  pgm.createIndex("st_anexo_versoes", "uf", {
    unique: true,
    where: "ativa",
    name: "st_anexo_versoes_uma_ativa",
  });

  pgm.createTable("st_anexo_itens", {
    versao_id: {
      type: "uuid",
      notNull: true,
      references: '"st_anexo_versoes"',
      onDelete: "CASCADE",
    },
    // "3.3.1"; ordem guarda a posição no anexo
    item: { type: "varchar(20)", notNull: true },
    ordem: { type: "integer", notNull: true },
    segmento: { type: "text" },
    titulo: { type: "boolean", notNull: true, default: false },
    revogado: { type: "boolean", notNull: true, default: false },
    cest: { type: "varchar(100)" },
    // Texto do anexo ("2201.1 e 2201.9") e os códigos só com dígitos (prefixos de 4 a 8)
    ncm_texto: { type: "text" },
    ncms: { type: "varchar(8)[]", notNull: true, default: "{}" },
    descricao: { type: "text" },
    // Palavras da descrição que estreitam o NCM (vazio = o item cobre o código todo)
    restricao: { type: "text[]", notNull: true, default: "{}" },
    acordos: { type: "text" },
    mva_ajustada: { type: "text" },
    mva_original: { type: "text" },
    pagina: { type: "smallint", notNull: true },
  });

  pgm.addConstraint("st_anexo_itens", "st_anexo_itens_pkey", {
    primaryKey: ["versao_id", "item"],
  });
};

exports.down = false;
