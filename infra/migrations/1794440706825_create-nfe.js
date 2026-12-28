// Base de produtos de fornecedores, montada a partir dos XMLs de NF-e de
// entrada dos clientes (/importar-xml). Serve de referência para o NCM:
// o mesmo produto (EAN ou código do fornecedor) e o NCM que o fornecedor usou.
// Guarda só os campos usados; o XML inteiro não é armazenado.
exports.up = (pgm) => {
  pgm.createTable("nfe_notas", {
    chave: { type: "char(44)", primaryKey: true },
    serie: { type: "integer", notNull: true },
    numero: { type: "integer", notNull: true },
    emissao: { type: "timestamptz", notNull: true },
    // tpNF: 0 entrada, 1 saída (do ponto de vista do emitente)
    tipo: { type: "smallint", notNull: true },
    emitente_documento: { type: "varchar(14)", notNull: true },
    emitente_nome: { type: "varchar(255)", notNull: true },
    emitente_uf: { type: "char(2)" },
    destinatario_documento: { type: "varchar(20)" },
    destinatario_nome: { type: "varchar(255)" },
    destinatario_uf: { type: "char(2)" },
    importado_por: {
      type: "uuid",
      references: '"users"',
      onDelete: "SET NULL",
    },
    importado_em: {
      type: "timestamptz",
      notNull: true,
      default: pgm.func("timezone('utc', now())"),
    },
  });
  pgm.createIndex("nfe_notas", "emitente_documento");
  pgm.createIndex("nfe_notas", "destinatario_documento");

  pgm.createTable("nfe_itens", {
    chave: {
      type: "char(44)",
      notNull: true,
      references: '"nfe_notas"',
      onDelete: "CASCADE",
    },
    n_item: { type: "smallint", notNull: true },
    // cProd: código do produto no fornecedor
    codigo: { type: "varchar(60)", notNull: true },
    gtin: { type: "varchar(14)" },
    gtin_trib: { type: "varchar(14)" },
    descricao: { type: "varchar(255)", notNull: true },
    ncm: { type: "varchar(8)", notNull: true },
    cest: { type: "varchar(7)" },
    extipi: { type: "varchar(3)" },
    cfop: { type: "varchar(4)", notNull: true },
    unidade: { type: "varchar(6)" },
    origem: { type: "varchar(1)" },
    // CST (2 dígitos) ou CSOSN (3 dígitos) do ICMS
    cst_icms: { type: "varchar(3)" },
  });
  pgm.addConstraint("nfe_itens", "nfe_itens_pkey", {
    primaryKey: ["chave", "n_item"],
  });
  pgm.createIndex("nfe_itens", "ncm");
  pgm.createIndex("nfe_itens", "gtin");
  pgm.createIndex("nfe_itens", "codigo");
};

exports.down = false;
