// Validação e correção de NCM contra a Tabela NCM oficial (funções puras,
// usadas pelo servidor e pela página /validar-ncm).
//
// As regras corrigem ERRO DE DIGITAÇÃO, não a classificação: um NCM válido
// pode continuar sendo a classificação errada para o produto. Para isso há a
// referência dos fornecedores (utils/fornecedores.ts), sempre decidida pelo
// usuário.

import { ROTULO_CONFIANCA, type ReferenciaFornecedor } from "./fornecedores";
import { formatarDocumento } from "./nfe";

export type SituacaoNcm =
  | "valido"
  | "corrigido_auto"
  | "corrigido_manual"
  | "corrigido_fornecedor"
  | "invalido";

export const ROTULO_SITUACAO: Record<SituacaoNcm, string> = {
  valido: "Válido",
  corrigido_auto: "Corrigido automaticamente",
  corrigido_manual: "Corrigido manualmente",
  corrigido_fornecedor: "Corrigido pelo fornecedor",
  invalido: "Pendente",
};

export interface CandidatoNcm {
  codigo: string;
  regra: string;
  caminho: string;
}

export interface ResultadoNcm {
  ncmOriginal: string;
  situacao: Exclude<SituacaoNcm, "corrigido_manual" | "corrigido_fornecedor">;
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
  fornecedor: "NCM do fornecedor aceito",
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
  // PRO_REF (opcional): referência do produto, comparada ao código no fornecedor
  ref: string;
}

export const COLUNAS_PLANILHA = {
  codigo: "PRO_COD",
  nome: "PRO_NOME",
  ncm: "PRO_CF",
} as const;
export const COLUNA_REF = "PRO_REF";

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
  const iRef = cabecalho.indexOf(COLUNA_REF);
  const produtos = rows
    .slice(1)
    .map((row, i) => ({
      linha: i + 2,
      codigo: texto(row[indice.codigo]),
      nome: texto(row[indice.nome]),
      ncm: texto(row[indice.ncm]),
      ref: iRef < 0 ? "" : texto(row[iRef]),
    }))
    .filter((p) => p.codigo || p.nome || p.ncm);

  return { produtos, erro: null };
}

// ─── Referência dos fornecedores ───────────────────────────────────────────

// Referência devolvida por POST /api/v1/ncm/referencias
export interface ReferenciaNcm extends ReferenciaFornecedor {
  // descrição oficial do NCM do fornecedor (null se fora da tabela vigente)
  caminho: string | null;
  vigente: boolean;
}

export type Comparacao = "sem_referencia" | "confere" | "diverge";
export type DecisaoFornecedor = "aceito" | "mantido" | null;

export const ROTULO_COMPARACAO: Record<Comparacao, string> = {
  sem_referencia: "Sem referência",
  confere: "Confere com o fornecedor",
  diverge: "Diverge do fornecedor",
};

export const ROTULO_DECISAO = {
  aceito: "Aceito (NCM do fornecedor)",
  mantido: "Mantido (NCM do cliente)",
  pendente: "Pendente",
} as const;

// Compara com o NCM do cliente (depois da correção de digitação ou da escolha
// manual), não com o final: aceitar o NCM do fornecedor não apaga a divergência
export function compararFornecedor(l: {
  ncmCliente: string | null;
  referencia: ReferenciaNcm | null;
}): Comparacao {
  if (!l.referencia) return "sem_referencia";
  return l.referencia.ncm === l.ncmCliente ? "confere" : "diverge";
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
  // NCM do cliente e descrição oficial dele (antes de aceitar o do fornecedor)
  ncmCliente: string | null;
  caminhoCliente: string | null;
  referencia: ReferenciaNcm | null;
  decisao: DecisaoFornecedor;
}

export interface VersaoNcm {
  vigencia: string;
  ato: string;
}

export interface BaseFornecedores {
  produtos: number;
  fornecedores: number;
}

export type Celula = { value: string | number; fontWeight?: "bold" } | null;

export const celula = (value: string | number | null | undefined, negrito = false): Celula =>
  value === null || value === undefined || value === ""
    ? null
    : { value, ...(negrito ? { fontWeight: "bold" as const } : {}) };

export function contarSituacoes(linhas: Array<{ situacao: SituacaoNcm }>) {
  const total: Record<SituacaoNcm, number> = {
    valido: 0,
    corrigido_auto: 0,
    corrigido_manual: 0,
    corrigido_fornecedor: 0,
    invalido: 0,
  };
  for (const l of linhas) total[l.situacao]++;
  return total;
}

export function contarFornecedor(
  linhas: Array<Pick<LinhaRelatorio, "ncmCliente" | "referencia" | "decisao">>,
) {
  const total = { comReferencia: 0, confere: 0, diverge: 0, aceito: 0, mantido: 0, pendente: 0 };
  for (const l of linhas) {
    const c = compararFornecedor(l);
    if (c === "sem_referencia") continue;
    total.comReferencia++;
    total[c]++;
    if (c === "diverge") total[l.decisao ?? "pendente"]++;
  }
  return total;
}

const ORDEM_CONFIANCA = { alta: 0, media: 1, baixa: 2 } as const;

const notaDeOrigem = (r: ReferenciaNcm) =>
  `${r.fornecedorNome} — "${r.descricao}" (NF ${r.ultimaNota}; ${r.notas} nota${r.notas > 1 ? "s" : ""})`;

// Abas: Resumo, Produtos, Divergências com fornecedores e Para o Siafw (só os
// alterados, PRO_COD + PRO_CF). NCM sempre como texto (zero à esquerda).
export function montarRelatorio(
  linhas: LinhaRelatorio[],
  versao: VersaoNcm,
  dataAnalise: string,
  base: BaseFornecedores | null = null,
) {
  const total = contarSituacoes(linhas);
  const forn = contarFornecedor(linhas);
  const alterados = linhas.filter((l) => l.situacao.startsWith("corrigido_") && l.ncm);

  const resumo: Celula[][] = [
    [celula("Relatório de validação de NCM", true)],
    [],
    [celula("Fonte"), celula("Tabela NCM vigente - Portal Único Siscomex")],
    [celula("Vigência da tabela"), celula(versao.vigencia)],
    [celula("Ato legal"), celula(versao.ato)],
    [celula("Data da análise"), celula(dataAnalise)],
    [],
    [celula("Situação", true), celula("Produtos", true)],
    ...(Object.keys(ROTULO_SITUACAO) as SituacaoNcm[]).map((s) => [
      celula(ROTULO_SITUACAO[s]),
      celula(total[s]),
    ]),
    [celula("Total", true), celula(linhas.length, true)],
    [],
    [celula("Referência dos fornecedores (NF-e de entrada)", true)],
    [
      celula("Base de referência"),
      celula(
        base?.produtos
          ? `${base.produtos} produtos de ${base.fornecedores} fornecedores`
          : "Sem notas importadas",
      ),
    ],
    [celula("Produtos com referência"), celula(forn.comReferencia)],
    [celula("Conferem com o fornecedor"), celula(forn.confere)],
    [celula("Divergem do fornecedor"), celula(forn.diverge)],
    [celula("   " + ROTULO_DECISAO.aceito), celula(forn.aceito)],
    [celula("   " + ROTULO_DECISAO.mantido), celula(forn.mantido)],
    [celula("   " + ROTULO_DECISAO.pendente), celula(forn.pendente)],
    [],
    [
      celula(
        "As correções automáticas tratam erros de digitação do código. Um NCM válido não garante que a classificação do produto esteja correta: confira as divergências com os fornecedores.",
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
      "Descrição oficial do NCM final",
      "NCM do fornecedor",
      "Descrição oficial do NCM do fornecedor",
      "Confiança",
      "Comparação",
      "Referência na nota",
    ].map((t) => celula(t, true)),
    ...linhas.map((l) => [
      celula(l.codigo),
      celula(l.nome),
      celula(l.ncmOriginal),
      celula(ROTULO_SITUACAO[l.situacao]),
      celula(l.ncm),
      celula(l.regra),
      celula(l.caminho),
      celula(l.referencia?.ncm),
      celula(l.referencia ? (l.referencia.caminho ?? "NCM fora da tabela vigente") : null),
      celula(l.referencia ? ROTULO_CONFIANCA[l.referencia.confianca] : null),
      celula(ROTULO_COMPARACAO[compararFornecedor(l)]),
      celula(l.referencia ? notaDeOrigem(l.referencia) : null),
    ]),
  ];

  const divergentes = linhas
    .filter((l) => compararFornecedor(l) === "diverge")
    .sort(
      (a, b) =>
        ORDEM_CONFIANCA[a.referencia!.confianca] - ORDEM_CONFIANCA[b.referencia!.confianca] ||
        a.nome.localeCompare(b.nome),
    );
  const divergencias: Celula[][] = [
    [
      "PRO_COD",
      "PRO_NOME",
      "NCM do cliente",
      "Descrição oficial do NCM do cliente",
      "NCM do fornecedor",
      "Descrição oficial do NCM do fornecedor",
      "Descrição na nota",
      "CNPJ do fornecedor",
      "Fornecedor",
      "Código no fornecedor",
      "Notas que confirmam",
      "Última nota",
      "Confiança",
      "Critério",
      "Decisão",
    ].map((t) => celula(t, true)),
    ...divergentes.map((l) => {
      const r = l.referencia!;
      return [
        celula(l.codigo),
        celula(l.nome),
        celula(l.ncmCliente ?? l.ncmOriginal),
        celula(l.caminhoCliente ?? "NCM inexistente na tabela vigente"),
        celula(r.ncm),
        celula(r.caminho ?? "NCM fora da tabela vigente"),
        celula(r.descricao),
        celula(formatarDocumento(r.fornecedorDocumento)),
        celula(r.fornecedorNome),
        celula(r.codigo),
        celula(r.notas),
        celula(`${r.ultimaNota} (${r.ultimaEmissao.slice(0, 10)})`),
        celula(ROTULO_CONFIANCA[r.confianca]),
        celula(r.criterio === "referencia" ? "PRO_REF = código no fornecedor" : "Descrição"),
        celula(ROTULO_DECISAO[l.decisao ?? "pendente"]),
      ];
    }),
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

  return { resumo, produtos, divergencias, siafw, total, fornecedores: forn };
}
