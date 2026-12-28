// Correção do ICMS pela substituição tributária (funções puras, usadas pela
// página /corrigir-icms).
//
// O produto está na ST quando o NCM dele começa por um código listado no
// Anexo 1 do RICMS/BA. Mas o anexo restringe pela descrição: "Tubos de
// plásticos, para uso na construção" (3917) não cobre todo tubo de plástico.
// Por isso cada item traz a `restricao` (palavras da descrição do item que não
// estão no texto oficial do NCM): com restrição, quem decide é o usuário;
// sem restrição, a divergência pode ser aceita em lote.
//
// Só a dimensão ST é conferida: um CST 20 (redução de base) ou 40 (isenta)
// fora da ST continua como está.

import { celula, type Celula } from "./ncm";

export type Regime = "simples" | "normal";

export interface ItemAnexo {
  item: string;
  segmento: string | null;
  cest: string | null;
  ncmTexto: string | null;
  // prefixos de 4 a 8 dígitos
  ncms: string[];
  descricao: string | null;
  restricao: string[];
  acordos: string | null;
  mvaAjustada: string | null;
  mvaOriginal: string | null;
}

export interface VersaoAnexo {
  uf: string;
  vigencia: string;
  ato: string;
  foraDaComparacao: string[];
}

export const ROTULO_REGIME: Record<Regime, string> = {
  simples: "Simples Nacional (CSOSN)",
  normal: "Regime normal (CST)",
};

// Colunas da exportação do Siafw
export const COLUNAS_ICMS = {
  codigo: "PRO_COD",
  nome: "PRO_NOME",
  ncm: "PRO_CF",
  cso: "PRO_CSO",
  cst: "PRO_ST2",
  cfop: "CFOP_CODSN",
  aliquota: "PRO_ICMS",
} as const;

export const REGRAS_ICMS = {
  // CSOSN: 201/202/203/500 têm ST; 500 = ICMS cobrado anteriormente por ST
  simples: { coluna: COLUNAS_ICMS.cso, st: 500, foraSt: 102, comSt: [201, 202, 203, 500] },
  // PRO_ST2 = origem + CST (0 = "000", 10 = "010", 560 = origem 5, CST 60):
  // CST 10/30/60/70 têm ST; 60 = ICMS cobrado anteriormente por ST
  normal: { coluna: COLUNAS_ICMS.cst, st: 60, foraSt: 0, comSt: [10, 30, 60, 70] },
  // CFOP_CODSN: venda de mercadoria com e sem ST (dentro e fora do estado)
  cfopSt: { "5.102": "5.405", "6.102": "6.404" } as Record<string, string>,
  cfopForaSt: { "5.405": "5.102", "6.404": "6.102" } as Record<string, string>,
  // PRO_ICMS no regime normal: alíquota interna da BA fora da ST; 0 na ST
  aliquotaInterna: 20.5,
} as const;

// ─── Planilha ──────────────────────────────────────────────────────────────

export interface ProdutoIcms {
  linha: number;
  codigo: string;
  nome: string;
  ncm: string;
  // PRO_CSO (simples) ou PRO_ST2 (normal), como número
  tributacao: number | null;
  cfop: string | null;
  aliquota: number | null;
}

export interface ColunasOpcionais {
  cfop: boolean;
  aliquota: boolean;
}

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const numero = (v: unknown) => {
  const t = texto(v).replace(",", ".");
  return t === "" || Number.isNaN(Number(t)) ? null : Number(t);
};

// Lê pelo cabeçalho; CFOP_CODSN (simples) e PRO_ICMS (normal) são opcionais
export function extrairProdutosIcms(
  rows: unknown[][],
  regime: Regime,
): { produtos: ProdutoIcms[]; colunas: ColunasOpcionais; erro: string | null } {
  const cabecalho = (rows[0] ?? []).map((c) => texto(c).toUpperCase());
  const col = (nome: string) => cabecalho.indexOf(nome);
  const obrigatorias = [
    COLUNAS_ICMS.codigo,
    COLUNAS_ICMS.nome,
    COLUNAS_ICMS.ncm,
    REGRAS_ICMS[regime].coluna,
  ];
  const faltando = obrigatorias.filter((c) => col(c) < 0);
  const colunas = {
    cfop: regime === "simples" && col(COLUNAS_ICMS.cfop) >= 0,
    aliquota: regime === "normal" && col(COLUNAS_ICMS.aliquota) >= 0,
  };
  if (faltando.length) {
    return {
      produtos: [],
      colunas,
      erro: `Coluna(s) não encontrada(s) na primeira linha: ${faltando.join(", ")}`,
    };
  }

  const i = {
    codigo: col(COLUNAS_ICMS.codigo),
    nome: col(COLUNAS_ICMS.nome),
    ncm: col(COLUNAS_ICMS.ncm),
    tributacao: col(REGRAS_ICMS[regime].coluna),
    cfop: col(COLUNAS_ICMS.cfop),
    aliquota: col(COLUNAS_ICMS.aliquota),
  };
  const produtos = rows
    .slice(1)
    .map((row, k) => ({
      linha: k + 2,
      codigo: texto(row[i.codigo]),
      nome: texto(row[i.nome]),
      ncm: texto(row[i.ncm]),
      tributacao: numero(row[i.tributacao]),
      cfop: colunas.cfop ? texto(row[i.cfop]) || null : null,
      aliquota: colunas.aliquota ? numero(row[i.aliquota]) : null,
    }))
    .filter((p) => p.codigo || p.nome || p.ncm);

  return { produtos, colunas, erro: null };
}

// ─── Comparação ────────────────────────────────────────────────────────────

// Itens do anexo cujo código é prefixo do NCM, do mais específico ao mais geral
export function itensDoNcm(ncm: string, itens: ItemAnexo[]) {
  return itens
    .map((item) => ({
      item,
      codigo: item.ncms
        .filter((c) => ncm.startsWith(c))
        .sort((a, b) => b.length - a.length)[0],
    }))
    .filter((x) => x.codigo)
    .sort((a, b) => b.codigo!.length - a.codigo!.length)
    .map((x) => x.item);
}

// "560" → "5" + "60" no regime normal; no simples o CSOSN é o próprio número
export function codigoTributacao(valor: number, regime: Regime) {
  return regime === "normal" ? valor % 100 : valor;
}

export function formatarTributacao(valor: number | null, regime: Regime) {
  if (valor === null) return "—";
  return regime === "normal" ? String(valor).padStart(3, "0") : String(valor);
}

export type SituacaoIcms = "confere" | "diverge" | "sem_ncm";

export const ROTULO_SITUACAO_ICMS: Record<SituacaoIcms, string> = {
  confere: "Confere",
  diverge: "Diverge",
  sem_ncm: "Sem NCM válido",
};

export interface Esperado {
  tributacao: number;
  cfop: string | null;
  aliquota: number | null;
}

export interface ResultadoIcms {
  situacao: SituacaoIcms;
  // NCM na ST pelo anexo
  naSt: boolean;
  itens: ItemAnexo[];
  // Na ST, mas todos os itens que casaram descrevem algo mais estreito que o NCM
  restrito: boolean;
  esperado: Esperado | null;
  motivo: string | null;
}

export function classificarIcms(
  produto: { ncm: string | null; tributacao: number | null; cfop: string | null; aliquota: number | null },
  itens: ItemAnexo[],
  regime: Regime,
  colunas: ColunasOpcionais,
): ResultadoIcms {
  const regra = REGRAS_ICMS[regime];
  if (!produto.ncm || !/^\d{8}$/.test(produto.ncm)) {
    return { situacao: "sem_ncm", naSt: false, itens: [], restrito: false, esperado: null, motivo: null };
  }

  const casados = itensDoNcm(produto.ncm, itens);
  const naSt = casados.length > 0;
  const restrito = naSt && casados.every((i) => i.restricao.length > 0);
  const base = { naSt, itens: casados, restrito };

  const atual = produto.tributacao;
  const temSt = atual !== null && (regra.comSt as readonly number[]).includes(codigoTributacao(atual, regime));
  const cfopEsperado = (cfop: string | null, st: boolean) =>
    cfop ? ((st ? REGRAS_ICMS.cfopSt[cfop] : REGRAS_ICMS.cfopForaSt[cfop]) ?? cfop) : null;

  if (atual === null || temSt !== naSt) {
    // Preserva a origem do CST (regime normal)
    const origem = regime === "normal" && atual !== null ? Math.floor(atual / 100) * 100 : 0;
    return {
      ...base,
      situacao: "diverge",
      esperado: {
        tributacao: origem + (naSt ? regra.st : regra.foraSt),
        cfop: colunas.cfop ? cfopEsperado(produto.cfop, naSt) : null,
        aliquota: colunas.aliquota ? (naSt ? 0 : REGRAS_ICMS.aliquotaInterna) : null,
      },
      motivo:
        atual === null
          ? `${regra.coluna} vazio`
          : naSt
            ? "NCM no Anexo 1, tributação sem ST"
            : "NCM fora do Anexo 1, tributação com ST",
    };
  }

  // Tributação certa, CFOP do outro lado (ex.: CSOSN 500 com CFOP 5.102)
  const cfopCerto = colunas.cfop ? cfopEsperado(produto.cfop, naSt) : null;
  if (cfopCerto && cfopCerto !== produto.cfop) {
    return {
      ...base,
      situacao: "diverge",
      esperado: { tributacao: atual, cfop: cfopCerto, aliquota: null },
      motivo: `CFOP ${produto.cfop} incompatível com ${naSt ? "ST" : "tributação sem ST"}`,
    };
  }

  return { ...base, situacao: "confere", esperado: null, motivo: null };
}

// ─── Relatório ─────────────────────────────────────────────────────────────

export type DecisaoIcms = "aceito" | "mantido" | null;

export const ROTULO_DECISAO_ICMS = {
  aceito: "Aceita",
  mantido: "Mantida (sem alteração)",
  pendente: "Pendente",
} as const;

export interface LinhaIcms extends ResultadoIcms {
  codigo: string;
  nome: string;
  ncmOriginal: string;
  ncm: string | null;
  // descrição oficial do NCM (Tabela NCM)
  caminho: string | null;
  tributacao: number | null;
  cfop: string | null;
  aliquota: number | null;
  decisao: DecisaoIcms;
}

// Divergência que pode ser aceita em lote: sem restrição de descrição
export const aceitavelEmLote = (l: LinhaIcms) =>
  l.situacao === "diverge" && !l.restrito && l.decisao === null;

export function contarIcms(linhas: LinhaIcms[]) {
  const diverge = linhas.filter((l) => l.situacao === "diverge");
  return {
    total: linhas.length,
    naSt: linhas.filter((l) => l.naSt).length,
    confere: linhas.filter((l) => l.situacao === "confere").length,
    diverge: diverge.length,
    semNcm: linhas.filter((l) => l.situacao === "sem_ncm").length,
    restritas: diverge.filter((l) => l.restrito).length,
    aceito: diverge.filter((l) => l.decisao === "aceito").length,
    mantido: diverge.filter((l) => l.decisao === "mantido").length,
    pendente: diverge.filter((l) => l.decisao === null).length,
  };
}

const descreverItem = (i: ItemAnexo) => `${i.item}${i.cest ? ` (CEST ${i.cest})` : ""}`;
const codigoSiafw = (codigo: string) => (/^\d+$/.test(codigo) ? Number(codigo) : codigo);

export function montarRelatorioIcms(
  linhas: LinhaIcms[],
  versao: VersaoAnexo,
  regime: Regime,
  colunas: ColunasOpcionais,
  dataAnalise: string,
) {
  const total = contarIcms(linhas);
  const colTrib = REGRAS_ICMS[regime].coluna;
  const trib = (v: number | null) => formatarTributacao(v, regime);

  const resumo: Celula[][] = [
    [celula("Relatório de correção do ICMS (substituição tributária)", true)],
    [],
    [celula("Fonte"), celula(`Anexo 1 do RICMS/${versao.uf} - SEFAZ`)],
    [celula("Redação"), celula(versao.vigencia)],
    [celula("Modificações"), celula(versao.ato)],
    [celula("Regime"), celula(ROTULO_REGIME[regime])],
    [celula("Data da análise"), celula(dataAnalise)],
    [],
    [celula("Produtos", true), celula(total.total, true)],
    [celula("Com NCM no Anexo 1"), celula(total.naSt)],
    [celula("Tributação confere"), celula(total.confere)],
    [celula("Tributação diverge"), celula(total.diverge)],
    [celula("   com restrição de descrição (decisão manual)"), celula(total.restritas)],
    [celula("   " + ROTULO_DECISAO_ICMS.aceito), celula(total.aceito)],
    [celula("   " + ROTULO_DECISAO_ICMS.mantido), celula(total.mantido)],
    [celula("   " + ROTULO_DECISAO_ICMS.pendente), celula(total.pendente)],
    [celula("Sem NCM válido (não comparados)"), celula(total.semNcm)],
    [],
    [
      celula(
        "O NCM indica a ST, mas o anexo restringe pela descrição: quando a descrição do item é mais estreita que o NCM (ex.: \"para uso na construção\"), confira se o produto se enquadra.",
      ),
    ],
    ...(versao.foraDaComparacao.length
      ? [[celula(`Fora da comparação (o anexo remete a outro anexo, sem NCM): ${versao.foraDaComparacao.join("; ")}`)]]
      : []),
  ];

  const produtos: Celula[][] = [
    [
      "PRO_COD",
      "PRO_NOME",
      "NCM",
      "Descrição oficial do NCM",
      "No Anexo 1",
      "Itens do anexo",
      "Descrição do item do anexo",
      "Restrição (palavras do item que estreitam o NCM)",
      `${colTrib} atual`,
      ...(colunas.cfop ? ["CFOP_CODSN atual"] : []),
      `${colTrib} esperado`,
      ...(colunas.cfop ? ["CFOP_CODSN esperado"] : []),
      ...(colunas.aliquota ? ["PRO_ICMS esperado"] : []),
      "Situação",
      "Motivo",
      "Decisão",
    ].map((t) => celula(t, true)),
    ...linhas.map((l) => [
      celula(l.codigo),
      celula(l.nome),
      celula(l.ncm ?? l.ncmOriginal),
      celula(l.caminho),
      celula(l.situacao === "sem_ncm" ? null : l.naSt ? "Sim" : "Não"),
      celula(l.itens.map(descreverItem).join("; ")),
      celula(l.itens.map((i) => `${i.item}: ${i.descricao}`).join(" | ")),
      celula(l.restrito ? l.itens.map((i) => `${i.item}: ${i.restricao.join(", ")}`).join(" | ") : null),
      celula(trib(l.tributacao)),
      ...(colunas.cfop ? [celula(l.cfop)] : []),
      celula(l.esperado ? trib(l.esperado.tributacao) : null),
      ...(colunas.cfop ? [celula(l.esperado?.cfop)] : []),
      ...(colunas.aliquota ? [celula(l.esperado?.aliquota)] : []),
      celula(ROTULO_SITUACAO_ICMS[l.situacao]),
      celula(l.motivo),
      celula(l.situacao === "diverge" ? ROTULO_DECISAO_ICMS[l.decisao ?? "pendente"] : null),
    ]),
  ];

  // Restritas por último: são as que pedem análise
  const divergentes = linhas
    .filter((l) => l.situacao === "diverge")
    .sort((a, b) => Number(a.restrito) - Number(b.restrito) || a.nome.localeCompare(b.nome));
  const divergencias: Celula[][] = [
    [
      "PRO_COD",
      "PRO_NOME",
      "NCM",
      "Descrição oficial do NCM",
      "Segmento do anexo",
      "Item / CEST",
      "Descrição do item do anexo",
      "Restrição",
      `${colTrib} atual`,
      `${colTrib} esperado`,
      ...(colunas.cfop ? ["CFOP_CODSN atual", "CFOP_CODSN esperado"] : []),
      "Motivo",
      "Decisão",
    ].map((t) => celula(t, true)),
    ...divergentes.map((l) => [
      celula(l.codigo),
      celula(l.nome),
      celula(l.ncm),
      celula(l.caminho),
      celula([...new Set(l.itens.map((i) => i.segmento))].filter(Boolean).join("; ")),
      celula(l.itens.map(descreverItem).join("; ")),
      celula(l.itens.map((i) => `${i.item}: ${i.descricao}`).join(" | ")),
      celula(
        l.naSt
          ? l.restrito
            ? l.itens.map((i) => i.restricao.join(", ")).join(" | ")
            : "Sem restrição"
          : null,
      ),
      celula(trib(l.tributacao)),
      celula(trib(l.esperado!.tributacao)),
      ...(colunas.cfop ? [celula(l.cfop), celula(l.esperado!.cfop)] : []),
      celula(l.motivo),
      celula(ROTULO_DECISAO_ICMS[l.decisao ?? "pendente"]),
    ]),
  ];

  // Só as aceitas, com as colunas do Siafw. CST/CSOSN em texto com os zeros, como o
  // Siafw grava (PRO_ST2 "060"): número na planilha perderia o zero à esquerda.
  const aceitas = linhas.filter((l) => l.situacao === "diverge" && l.decisao === "aceito");
  const siafw: Celula[][] = [
    [
      COLUNAS_ICMS.codigo,
      colTrib,
      ...(colunas.cfop ? [COLUNAS_ICMS.cfop] : []),
      ...(colunas.aliquota ? [COLUNAS_ICMS.aliquota] : []),
    ].map((t) => celula(t, true)),
    ...aceitas.map((l) => [
      celula(codigoSiafw(l.codigo)),
      celula(formatarTributacao(l.esperado!.tributacao, regime)),
      ...(colunas.cfop ? [celula(l.esperado!.cfop)] : []),
      ...(colunas.aliquota ? [celula(l.esperado!.aliquota)] : []),
    ]),
  ];

  return { resumo, produtos, divergencias, siafw, total };
}
