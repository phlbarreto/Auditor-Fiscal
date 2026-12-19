// Leitura da tabela de Classificação Tributária do IBS e da CBS (cClassTrib),
// publicada no Portal Nacional da NF-e como planilha ("Tabela IT 2025.002
// v.X.YY - cClassTrib.xlsx"). JS puro: usado pelo script de importação e
// testado no vitest. Recebe as linhas já lidas (read-excel-file).
//
// A aba "cClass <data>" traz um código por linha: CST (3 dígitos), cClassTrib
// (6 dígitos, começando pelo CST), percentuais de redução, o número do anexo
// da LC 214/2025 (1 a 16; números maiores são códigos internos de artigos) e
// em quais documentos o código pode ser usado.

const COLUNAS = {
  cst: "CST-IBS/CBS",
  codigo: "cClassTrib",
  nome: "Nome cClassTrib",
  descricao: "Descrição cClassTrib",
  lc: "LC 214/25",
  tipoAliquota: "Tipo de Alíquota",
  pRedIbs: "pRedIBS",
  pRedCbs: "pRedCBS",
  inicio: "dIniVig",
  fim: "dFimVig",
  nfe: "indNFe",
  nfce: "indNFCe",
  anexo: "ANEXO",
};

// Só os números de 1 a 16 são anexos da LC 214
const MAX_ANEXO = 16;

const texto = (v) => (v === null || v === undefined ? "" : String(v).trim());

const data = (v) => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = texto(v);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

// "Tabela IT 2025.002 v.1.71 - cClassTrib.xlsx" → "1.71"
export function versaoDoArquivo(nome) {
  return /v\.?\s*(\d+\.\d+)/i.exec(String(nome ?? ""))?.[1] ?? null;
}

// Aba dos códigos: "cClass 2026-09-01" (a data é a da publicação)
export function abaDosCodigos(nomes) {
  return nomes.find((n) => /^cClass\b/i.test(n)) ?? null;
}

export function lerCClassTrib(rows) {
  const cabecalho = (rows[0] ?? []).map(texto);
  const indice = Object.fromEntries(
    Object.entries(COLUNAS).map(([campo, nome]) => [campo, cabecalho.indexOf(nome)]),
  );
  const faltando = ["cst", "codigo", "nome", "pRedIbs", "pRedCbs", "nfe", "anexo"]
    .filter((c) => indice[c] < 0)
    .map((c) => COLUNAS[c]);
  if (faltando.length) {
    throw new Error(
      `Planilha não parece a tabela cClassTrib (colunas ausentes: ${faltando.join(", ")})`,
    );
  }

  const valor = (row, campo) => (indice[campo] < 0 ? null : row[indice[campo]]);
  return rows
    .slice(1)
    .filter((row) => texto(valor(row, "codigo")))
    .map((row) => {
      const anexo = Number(valor(row, "anexo"));
      return {
        codigo: texto(valor(row, "codigo")).padStart(6, "0"),
        cst: texto(valor(row, "cst")).padStart(3, "0"),
        nome: texto(valor(row, "nome")),
        descricao: texto(valor(row, "descricao")) || null,
        lc: texto(valor(row, "lc")) || null,
        tipoAliquota: texto(valor(row, "tipoAliquota")) || null,
        pRedIbs: Number(valor(row, "pRedIbs")) || 0,
        pRedCbs: Number(valor(row, "pRedCbs")) || 0,
        anexo: Number.isInteger(anexo) && anexo >= 1 && anexo <= MAX_ANEXO ? anexo : null,
        nfe: Number(valor(row, "nfe")) === 1,
        nfce: Number(valor(row, "nfce")) === 1,
        inicioVigencia: data(valor(row, "inicio")),
        fimVigencia: data(valor(row, "fim")),
      };
    });
}

export function conferirCClassTrib(itens) {
  const erros = [];
  if (itens.length < 50) erros.push(`Só ${itens.length} códigos lidos`);
  const vistos = new Set();
  for (const i of itens) {
    if (!/^\d{6}$/.test(i.codigo)) erros.push(`cClassTrib inválido: ${i.codigo}`);
    else if (!i.codigo.startsWith(i.cst)) {
      erros.push(`cClassTrib ${i.codigo} não começa pelo CST ${i.cst}`);
    }
    if (vistos.has(i.codigo)) erros.push(`cClassTrib repetido: ${i.codigo}`);
    vistos.add(i.codigo);
  }
  if (!vistos.has("000001")) erros.push("Falta o 000001 (tributação integral)");
  return erros;
}
