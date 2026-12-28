// Tabela NCM oficial (Siscomex), carregada por `npm run ncm:importar`.
// Cada importação é uma versão (ncm_versoes); só uma fica ativa e é a usada
// na validação. As anteriores ficam para auditoria (qual tabela embasou um
// relatório).
exports.up = (pgm) => {
  pgm.createTable("ncm_versoes", {
    id: {
      type: "uuid",
      primaryKey: true,
      default: pgm.func("gen_random_uuid()"),
    },
    // Ex.: "Vigente em 10/11/2026"
    vigencia: { type: "varchar(100)", notNull: true },
    // Ex.: "Resolução Gecex nº 926/2026"
    ato: { type: "varchar(200)", notNull: true },
    arquivo: { type: "varchar(255)", notNull: true },
    total: { type: "integer", notNull: true },
    ativa: { type: "boolean", notNull: true, default: false },
    importada_em: {
      type: "timestamptz",
      notNull: true,
      default: pgm.func("timezone('utc', now())"),
    },
  });

  // No máximo uma versão ativa
  pgm.createIndex("ncm_versoes", "ativa", {
    unique: true,
    where: "ativa",
    name: "ncm_versoes_uma_ativa",
  });

  pgm.createTable("ncm", {
    versao_id: {
      type: "uuid",
      notNull: true,
      references: '"ncm_versoes"',
      onDelete: "CASCADE",
    },
    // Só dígitos (2 a 8); os de 8 dígitos são os que vão no produto
    codigo: { type: "varchar(8)", notNull: true },
    codigo_formatado: { type: "varchar(12)", notNull: true },
    nivel: { type: "smallint", notNull: true },
    descricao: { type: "text", notNull: true },
    // Descrições da hierarquia, do capítulo ao item ("A > B > C")
    caminho: { type: "text", notNull: true },
    data_inicio: { type: "date", notNull: true },
    data_fim: { type: "date", notNull: true },
    ato: { type: "varchar(100)", notNull: true },
  });

  pgm.addConstraint("ncm", "ncm_pkey", {
    primaryKey: ["versao_id", "codigo"],
  });
};

exports.down = false;
