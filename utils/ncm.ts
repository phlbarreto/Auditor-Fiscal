// Validação e correção de NCM contra a Tabela NCM oficial (funções puras,
// usadas pelo servidor e pela página /validar-ncm).
//
// As regras corrigem ERRO DE DIGITAÇÃO, não a classificação: um NCM válido
// pode continuar sendo a classificação errada para o produto.

export type SituacaoNcm =
  | "valido"
  | "corrigido_auto"
  | "corrigido_manual"
  | "invalido";

export const ROTULO_SITUACAO: Record<SituacaoNcm, string> = {
  valido: "Válido",
  corrigido_auto: "Corrigido automaticamente",
  corrigido_manual: "Corrigido manualmente",
  invalido: "Pendente",
};

export interface CandidatoNcm {
  codigo: string;
  regra: string;
  caminho: string;
}

export interface ResultadoNcm {
  ncmOriginal: string;
  situacao: Exclude<SituacaoNcm, "corrigido_manual">;
  ncm: string | null;
  regra: string | null;
  caminho: string | null;
  candidatos: CandidatoNcm[];
}

// Códigos de 8 dígitos vigentes → caminho completo da hierarquia
export type TabelaVigente = ReadonlyMap<string, string>;

export const REGRAS = {
  zeroEsquerda: "Zero à esquerda perdido (Excel)",
  digitosFim: "Dígitos a mais no fim",
  digitoAMais: "Um dígito a mais",
  digitoFaltando: "Um dígito faltando",
  digitoTrocado: "Um dígito trocado",
  manual: "Escolha manual",
} as const;

const MAX_CANDIDATOS = 10;
const DIGITOS = "0123456789";

export const soDigitos = (valor: unknown) =>
  String(valor ?? "").replace(/\D/g, "");

// Gera os códigos de 8 dígitos a uma "edição" de distância do informado
function variacoes(d: string): Array<{ codigo: string; regra: string }> {
  const out: Array<{ codigo: string; regra: string }> = [];
  if (d.length > 8) {
    out.push({ codigo: d.slice(0, 8), regra: REGRAS.digitosFim });
    if (d.length === 9) {
      for (let i = 0; i < 9; i++) {
        out.push({ codigo: d.slice(0, i) + d.slice(i + 1), regra: REGRAS.digitoAMais });
      }
    }
  }
  if (d.length === 8) {
    for (let i = 0; i < 8; i++) {
      for (const x of DIGITOS) {
        if (x !== d[i]) {
          out.push({ codigo: d.slice(0, i) + x + d.slice(i + 1), regra: REGRAS.digitoTrocado });
        }
      }
    }
  }
  if (d.length === 7) {
    for (let i = 0; i <= 7; i++) {
      for (const x of DIGITOS) {
        out.push({ codigo: d.slice(0, i) + x + d.slice(i), regra: REGRAS.digitoFaltando });
      }
    }
  }
  return out;
}

export function classificarNcm(valor: unknown, tabela: TabelaVigente): ResultadoNcm {
  const ncmOriginal = String(valor ?? "").trim();
  const d = soDigitos(valor);
  const resultado = (
    situacao: ResultadoNcm["situacao"],
    ncm: string | null,
    regra: string | null,
    candidatos: CandidatoNcm[] = [],
  ): ResultadoNcm => ({
    ncmOriginal,
    situacao,
    ncm,
    regra,
    caminho: ncm ? (tabela.get(ncm) ?? null) : null,
    candidatos,
  });

  if (!d) return resultado("invalido", null, "NCM não informado");

  // 1. Existe e está vigente
  if (d.length === 8 && tabela.has(d)) return resultado("valido", d, null);

  // 2. Excel guardou o NCM como número e apagou o zero (capítulos 01 a 09)
  if (d.length === 7 && tabela.has("0" + d)) {
    return resultado("corrigido_auto", "0" + d, REGRAS.zeroEsquerda);
  }

  // 3. Erros de digitação: variações que existem na tabela
  const encontrados = new Map<string, string>();
  for (const { codigo, regra } of variacoes(d)) {
    if (tabela.has(codigo) && !encontrados.has(codigo)) encontrados.set(codigo, regra);
  }
  const todos = [...encontrados].map(([codigo, regra]) => ({
    codigo,
    regra,
    caminho: tabela.get(codigo)!,
  }));

  // Só corrige sozinho se houver UMA variação na mesma posição (4 dígitos)
  const mesmaPosicao = todos.filter((c) => c.codigo.slice(0, 4) === d.slice(0, 4));
  if (mesmaPosicao.length === 1) {
    const [unico] = mesmaPosicao;
    return resultado("corrigido_auto", unico.codigo, unico.regra);
  }

  // Ambíguo ou sem variação: decide quem revisa. Mesma subposição (6
  // dígitos) primeiro, depois mesma posição, depois o resto
  const prioridade = (c: CandidatoNcm) =>
    c.codigo.slice(0, 6) === d.slice(0, 6) ? 0 : c.codigo.slice(0, 4) === d.slice(0, 4) ? 1 : 2;
  const candidatos = todos
    .sort((a, b) => prioridade(a) - prioridade(b) || a.codigo.localeCompare(b.codigo))
    .slice(0, MAX_CANDIDATOS);

  const motivo =
    d.length < 7 || d.length > 10
      ? `NCM com ${d.length} dígitos`
      : candidatos.length
        ? "NCM inexistente: mais de uma correção possível"
        : "NCM inexistente: nenhuma correção por digitação";
  return resultado("invalido", null, motivo, candidatos);
}

// ─── Planilha de entrada (exportação do Siafw) ──────────────────────────────

export interface ProdutoPlanilha {
  linha: number;
  codigo: string;
  nome: string;
  ncm: string;
}

export const COLUNAS_PLANILHA = {
  codigo: "PRO_COD",
  nome: "PRO_NOME",
  ncm: "PRO_CF",
} as const;

// Lê as linhas cruas (read-excel-file) pelo cabeçalho; ignora linhas vazias
export function extrairProdutos(rows: unknown[][]): {
  produtos: ProdutoPlanilha[];
  erro: string | null;
} {
  const cabecalho = (rows[0] ?? []).map((c) => String(c ?? "").trim().toUpperCase());
  const indice = {
    codigo: cabecalho.indexOf(COLUNAS_PLANILHA.codigo),
    nome: cabecalho.indexOf(COLUNAS_PLANILHA.nome),
    ncm: cabecalho.indexOf(COLUNAS_PLANILHA.ncm),
  };
  const faltando = (Object.keys(indice) as Array<keyof typeof indice>)
    .filter((k) => indice[k] < 0)
    .map((k) => COLUNAS_PLANILHA[k]);
  if (faltando.length) {
    return {
      produtos: [],
      erro: `Coluna(s) não encontrada(s) na primeira linha: ${faltando.join(", ")}`,
    };
  }

  const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
  const produtos = rows
    .slice(1)
    .map((row, i) => ({
      linha: i + 2,
      codigo: texto(row[indice.codigo]),
      nome: texto(row[indice.nome]),
      ncm: texto(row[indice.ncm]),
    }))
    .filter((p) => p.codigo || p.nome || p.ncm);

  return { produtos, erro: null };
}

// ─── Relatório ─────────────────────────────────────────────────────────────

export interface LinhaRelatorio {
  codigo: string;
  nome: string;
  ncmOriginal: string;
  situacao: SituacaoNcm;
  ncm: string | null;
  regra: string | null;
  caminho: string | null;
}

export interface VersaoNcm {
  vigencia: string;
  ato: string;
}

type Celula = { value: string | number; fontWeight?: "bold" } | null;

const celula = (value: string | number | null | undefined, negrito = false): Celula =>
  value === null || value === undefined || value === ""
    ? null
    : { value, ...(negrito ? { fontWeight: "bold" as const } : {}) };

export function contarSituacoes(linhas: Array<{ situacao: SituacaoNcm }>) {
  const total: Record<SituacaoNcm, number> = {
    valido: 0,
    corrigido_auto: 0,
    corrigido_manual: 0,
    invalido: 0,
  };
  for (const l of linhas) total[l.situacao]++;
  return total;
}

// Três abas: Resumo, Produtos e Para o Siafw (só os alterados, PRO_COD +
// PRO_CF). NCM sempre como texto para não perder o zero à esquerda.
export function montarRelatorio(
  linhas: LinhaRelatorio[],
  versao: VersaoNcm,
  dataAnalise: string,
) {
  const total = contarSituacoes(linhas);
  const alterados = linhas.filter(
    (l) => (l.situacao === "corrigido_auto" || l.situacao === "corrigido_manual") && l.ncm,
  );

  const resumo: Celula[][] = [
    [celula("Relatório de validação de NCM", true)],
    [],
    [celula("Fonte"), celula("Tabela NCM vigente - Portal Único Siscomex")],
    [celula("Vigência da tabela"), celula(versao.vigencia)],
    [celula("Ato legal"), celula(versao.ato)],
    [celula("Data da análise"), celula(dataAnalise)],
    [],
    [celula("Situação", true), celula("Produtos", true)],
    [celula(ROTULO_SITUACAO.valido), celula(total.valido)],
    [celula(ROTULO_SITUACAO.corrigido_auto), celula(total.corrigido_auto)],
    [celula(ROTULO_SITUACAO.corrigido_manual), celula(total.corrigido_manual)],
    [celula(ROTULO_SITUACAO.invalido), celula(total.invalido)],
    [celula("Total", true), celula(linhas.length, true)],
    [],
    [
      celula(
        "As correções tratam erros de digitação do código. Um NCM válido não garante que a classificação do produto esteja correta.",
      ),
    ],
  ];

  const produtos: Celula[][] = [
    [
      "PRO_COD",
      "PRO_NOME",
      "NCM original",
      "Situação",
      "NCM final",
      "Regra / motivo",
      "Descrição oficial (caminho completo)",
    ].map((t) => celula(t, true)),
    ...linhas.map((l) => [
      celula(l.codigo),
      celula(l.nome),
      celula(l.ncmOriginal),
      celula(ROTULO_SITUACAO[l.situacao]),
      celula(l.ncm),
      celula(l.regra),
      celula(l.caminho),
    ]),
  ];

  const siafw: Celula[][] = [
    [celula("PRO_COD", true), celula("PRO_CF", true)],
    // PRO_COD numérico como na exportação do Siafw (chave da atualização);
    // PRO_CF em texto para manter o zero à esquerda
    ...alterados.map((l) => [
      celula(/^\d+$/.test(l.codigo) ? Number(l.codigo) : l.codigo),
      celula(l.ncm),
    ]),
  ];

  return { resumo, produtos, siafw, total };
}
