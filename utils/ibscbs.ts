// Classificação do IBS e da CBS por produto (funções puras, usadas pela
// página /classificar-ibs-cbs).
//
// A redução de alíquota depende do NCM E da descrição: os anexos de bens da
// LC 214/2025 listam os NCMs, mas muitos itens restringem pelo produto ("Água
// sanitária" no 3808.94.19) ou pelo uso (dispositivos médicos, insumos
// agropecuários). Por isso:
//   - NCM em item SEM restrição → o cClassTrib do anexo (aceite em lote);
//   - NCM só em itens COM restrição → "revisar": o usuário escolhe entre
//     manter e aplicar uma das reduções;
//   - NCM fora dos anexos → 000001 (tributação integral).
// O cClassTrib que o fornecedor informou na NF-e é só evidência.

import { celula, type Celula } from "./ncm";

export const CLASSIFICACAO_PADRAO = "000001";

const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI"];
export const romano = (n: number) => ROMANOS[n - 1] ?? String(n);

export interface ClassTrib {
  codigo: string;
  cst: string;
  nome: string;
  pRedIbs: number;
  pRedCbs: number;
  anexo: number | null;
  nfe: boolean;
  nfce: boolean;
}

export interface ItemLc214 {
  anexo: number;
  item: string;
  tituloAnexo: string;
  grupo: string | null;
  descricao: string;
  ncms: string[];
  excecoes: string[];
  // anexo de finalidade (uso do produto); null nos anexos por descrição
  finalidade: string | null;
  // palavras do item que estreitam o NCM
  restricao: string[];
}

export interface VersoesIbsCbs {
  cclasstrib: { versao: string; publicacao: string | null };
  lc214: { arquivo: string; importadaEm: string };
}

export const itemRestrito = (i: ItemLc214) => Boolean(i.finalidade) || i.restricao.length > 0;

export function motivoRestricao(i: ItemLc214) {
  if (i.finalidade) return `só para ${i.finalidade}`;
  if (i.restricao.length) return `confira: ${i.restricao.join(", ")}`;
  return null;
}

// cClassTrib de venda do anexo: o que vale em NF-e e NFC-e (o 200005, só para
// órgãos públicos, fica de fora no Anexo IV)
export function cClassTribDoAnexo(anexo: number, tabela: ClassTrib[]) {
  const opcoes = tabela.filter((c) => c.anexo === anexo && c.nfe && c.nfce);
  return opcoes.length === 1 ? opcoes[0] : null;
}

// Itens cujo NCM é prefixo do produto (e sem exceção que o exclua), do mais
// específico ao mais geral
export function itensLc214DoNcm(ncm: string, itens: ItemLc214[]) {
  return itens
    .map((item) => ({
      item,
      tamanho: Math.max(0, ...item.ncms.filter((c) => ncm.startsWith(c)).map((c) => c.length)),
    }))
    .filter((x) => x.tamanho > 0 && !x.item.excecoes.some((c) => ncm.startsWith(c)))
    .sort((a, b) => b.tamanho - a.tamanho)
    .map((x) => x.item);
}

// ─── Planilha ──────────────────────────────────────────────────────────────

export const COLUNAS_IBS_CBS = {
  codigo: "PRO_COD",
  nome: "PRO_NOME",
  ncm: "PRO_CF",
  ref: "PRO_REF",
  cst: "PRO_ST_IBS_CBS",
  cClassTrib: "PRO_CLAS_IBS_CBS",
  redIbsUf: "PRO_SAI_REF_IBSUF_RED",
  redIbsMun: "PRO_SAI_REF_IBSMUN_RED",
  redCbs: "PRO_SAI_REF_CBS_RED",
} as const;

export interface ProdutoIbsCbs {
  linha: number;
  codigo: string;
  nome: string;
  ref: string;
  ncm: string;
  // com os zeros à esquerda que o Excel apagou ("0" → "000", "1" → "000001")
  cst: string | null;
  cClassTrib: string | null;
  // percentuais de redução cadastrados (null = coluna ausente ou vazia)
  redIbsUf: number | null;
  redIbsMun: number | null;
  redCbs: number | null;
}

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const codigo = (v: unknown, tamanho: number) => {
  const d = texto(v).replace(/\D/g, "");
  return d ? d.padStart(tamanho, "0") : null;
};
const numero = (v: unknown) => {
  const t = texto(v).replace(",", ".");
  return t === "" || Number.isNaN(Number(t)) ? null : Number(t);
};

export function extrairProdutosIbsCbs(rows: unknown[][]): {
  produtos: ProdutoIbsCbs[];
  temReducoes: boolean;
  erro: string | null;
} {
  const cabecalho = (rows[0] ?? []).map((c) => texto(c).toUpperCase());
  const col = (nome: string) => cabecalho.indexOf(nome);
  const C = COLUNAS_IBS_CBS;
  const faltando = [C.codigo, C.nome, C.ncm, C.cst, C.cClassTrib].filter((c) => col(c) < 0);
  const temReducoes = [C.redIbsUf, C.redIbsMun, C.redCbs].some((c) => col(c) >= 0);
  if (faltando.length) {
    return {
      produtos: [],
      temReducoes,
      erro: `Coluna(s) não encontrada(s) na primeira linha: ${faltando.join(", ")}`,
    };
  }
  const celulaDe = (row: unknown[], nome: string) => (col(nome) < 0 ? null : row[col(nome)]);
  const produtos = rows
    .slice(1)
    .map((row, k) => ({
      linha: k + 2,
      codigo: texto(celulaDe(row, C.codigo)),
      nome: texto(celulaDe(row, C.nome)),
      ref: texto(celulaDe(row, C.ref)),
      ncm: texto(celulaDe(row, C.ncm)),
      cst: codigo(celulaDe(row, C.cst), 3),
      cClassTrib: codigo(celulaDe(row, C.cClassTrib), 6),
      redIbsUf: numero(celulaDe(row, C.redIbsUf)),
      redIbsMun: numero(celulaDe(row, C.redIbsMun)),
      redCbs: numero(celulaDe(row, C.redCbs)),
    }))
    .filter((p) => p.codigo || p.nome || p.ncm);
  return { produtos, temReducoes, erro: null };
}

// ─── Classificação ─────────────────────────────────────────────────────────

export type SituacaoIbsCbs = "confere" | "diverge" | "revisar" | "sem_ncm";

export const ROTULO_SITUACAO_IBS_CBS: Record<SituacaoIbsCbs, string> = {
  confere: "Confere",
  diverge: "Diverge",
  revisar: "Revisar",
  sem_ncm: "Sem NCM válido",
};

// Uma redução possível para o produto: o cClassTrib e os itens que a justificam
export interface OpcaoReducao {
  classTrib: ClassTrib;
  itens: ItemLc214[];
  restrito: boolean;
}

export interface ResultadoIbsCbs {
  situacao: SituacaoIbsCbs;
  atual: ClassTrib | null;
  opcoes: OpcaoReducao[];
  // classificação proposta (null em "revisar" e "sem_ncm")
  esperado: ClassTrib | null;
  // proposta que depende de conferir a descrição ou o uso: decisão manual
  restrito: boolean;
  motivo: string | null;
}

export function classificarIbsCbs(
  produto: Pick<ProdutoIbsCbs, "cst" | "cClassTrib" | "redIbsUf" | "redIbsMun" | "redCbs"> & {
    ncm: string | null;
  },
  itens: ItemLc214[],
  tabela: ClassTrib[],
  temReducoes = false,
): ResultadoIbsCbs {
  const porCodigo = new Map(tabela.map((c) => [c.codigo, c]));
  const atual = (produto.cClassTrib && porCodigo.get(produto.cClassTrib)) || null;
  const padrao = porCodigo.get(CLASSIFICACAO_PADRAO)!;
  const base = { atual, opcoes: [] as OpcaoReducao[], esperado: null, restrito: false, motivo: null };

  if (!produto.ncm || !/^\d{8}$/.test(produto.ncm)) return { ...base, situacao: "sem_ncm" };

  // Opções de redução pelo NCM, agrupadas por cClassTrib
  const opcoes: OpcaoReducao[] = [];
  for (const item of itensLc214DoNcm(produto.ncm, itens)) {
    const classTrib = cClassTribDoAnexo(item.anexo, tabela);
    if (!classTrib) continue;
    const opcao = opcoes.find((o) => o.classTrib.codigo === classTrib.codigo);
    if (opcao) opcao.itens.push(item);
    else opcoes.push({ classTrib, itens: [item], restrito: true });
  }
  for (const o of opcoes) o.restrito = o.itens.every(itemRestrito);

  // Confere cClassTrib, CST e (se houver as colunas) as reduções cadastradas
  const bate = (c: ClassTrib) =>
    atual?.codigo === c.codigo &&
    produto.cst === c.cst &&
    (!temReducoes ||
      ((produto.redIbsUf ?? 0) === c.pRedIbs &&
        (produto.redIbsMun ?? 0) === c.pRedIbs &&
        (produto.redCbs ?? 0) === c.pRedCbs));
  const motivoDivergencia = (c: ClassTrib) =>
    atual?.codigo === c.codigo
      ? "CST ou redução cadastrada não confere com o cClassTrib"
      : !produto.cClassTrib
        ? "cClassTrib vazio"
        : !atual
          ? `cClassTrib ${produto.cClassTrib} não existe na tabela vigente`
          : null;

  const livres = opcoes.filter((o) => !o.restrito);
  if (livres.length) {
    const esperado = livres[0].classTrib;
    if (bate(esperado)) return { ...base, opcoes, situacao: "confere", esperado };
    return {
      ...base,
      opcoes,
      situacao: "diverge",
      esperado,
      // duas reduções diferentes sem restrição: o usuário escolhe
      restrito: livres.length > 1,
      motivo:
        motivoDivergencia(esperado) ??
        `NCM no Anexo ${romano(livres[0].itens[0].anexo)} da LC 214 (item ${livres[0].itens[0].item})`,
    };
  }

  if (opcoes.length) {
    const aplicada = opcoes.find((o) => o.classTrib.codigo === atual?.codigo);
    return {
      ...base,
      opcoes,
      situacao: "revisar",
      motivo: aplicada
        ? `A redução cadastrada (${aplicada.classTrib.codigo}) vale só para produtos ou usos específicos: confira se o produto se enquadra`
        : "NCM em anexo da LC 214 só para produtos ou usos específicos: confira",
    };
  }

  // Fora dos anexos: tributação integral, salvo classificação específica de
  // operação (ex.: 410xxx, medicamentos), que fica para conferência
  if (bate(padrao)) return { ...base, situacao: "confere", esperado: padrao };
  if (atual && atual.anexo === null && atual.codigo !== CLASSIFICACAO_PADRAO) {
    return {
      ...base,
      situacao: "revisar",
      motivo: `cClassTrib ${atual.codigo} (${atual.nome}) não depende do NCM: confira`,
    };
  }
  return {
    ...base,
    situacao: "diverge",
    esperado: padrao,
    motivo:
      motivoDivergencia(padrao) ??
      `NCM fora dos anexos da LC 214: o cClassTrib ${atual!.codigo} (Anexo ${romano(atual!.anexo!)}) não se aplica`,
  };
}

// ─── Decisões e relatório ──────────────────────────────────────────────────

export type DecisaoIbsCbs = "aceito" | "mantido" | null;

export const ROTULO_DECISAO_IBS_CBS = {
  aceito: "Aplicada",
  mantido: "Mantida (sem alteração)",
  pendente: "Pendente",
} as const;

export interface LinhaIbsCbs extends ResultadoIbsCbs {
  codigo: string;
  nome: string;
  ncmOriginal: string;
  ncm: string | null;
  caminho: string | null;
  cst: string | null;
  cClassTrib: string | null;
  redIbsUf: number | null;
  redIbsMun: number | null;
  redCbs: number | null;
  // cClassTrib que o fornecedor informou na NF-e (evidência)
  fornecedor: { nome: string; cClassTrib: string; descricao: string; nota: number } | null;
  decisao: DecisaoIbsCbs;
  // classificação aplicada ao aceitar
  escolhido: ClassTrib | null;
}

export const aceitavelEmLoteIbsCbs = (l: LinhaIbsCbs) =>
  l.situacao === "diverge" && !l.restrito && l.decisao === null;

export function contarIbsCbs(linhas: LinhaIbsCbs[]) {
  const comDecisao = linhas.filter((l) => l.situacao === "diverge" || l.situacao === "revisar");
  return {
    total: linhas.length,
    confere: linhas.filter((l) => l.situacao === "confere").length,
    diverge: linhas.filter((l) => l.situacao === "diverge").length,
    revisar: linhas.filter((l) => l.situacao === "revisar").length,
    semNcm: linhas.filter((l) => l.situacao === "sem_ncm").length,
    emAnexo: linhas.filter((l) => l.opcoes.length).length,
    aceito: comDecisao.filter((l) => l.decisao === "aceito").length,
    mantido: comDecisao.filter((l) => l.decisao === "mantido").length,
    pendente: comDecisao.filter((l) => l.decisao === null).length,
  };
}

const descreverClassTrib = (c: ClassTrib | null) =>
  c ? `${c.codigo} - ${c.nome}${c.pRedIbs ? ` (redução ${c.pRedIbs}%)` : ""}` : null;
const descreverOpcoes = (l: LinhaIbsCbs) =>
  l.opcoes
    .map((o) =>
      o.itens
        .map((i) => `${o.classTrib.codigo}: Anexo ${romano(i.anexo)} item ${i.item} - ${i.grupo ? `${i.grupo} > ` : ""}${i.descricao}`)
        .join(" | "),
    )
    .join(" | ");
const descreverRestricoes = (l: LinhaIbsCbs) =>
  l.opcoes
    .flatMap((o) => o.itens.map((i) => motivoRestricao(i)).filter(Boolean))
    .filter((v, k, a) => a.indexOf(v) === k)
    .join(" | ");
const codigoSiafw = (codigo: string) => (/^\d+$/.test(codigo) ? Number(codigo) : codigo);

export function montarRelatorioIbsCbs(
  linhas: LinhaIbsCbs[],
  versoes: VersoesIbsCbs,
  dataAnalise: string,
) {
  const total = contarIbsCbs(linhas);
  const resumo: Celula[][] = [
    [celula("Relatório de classificação do IBS e da CBS", true)],
    [],
    [celula("Tabela cClassTrib"), celula(`Portal da NF-e, versão ${versoes.cclasstrib.versao}${versoes.cclasstrib.publicacao ? ` (${versoes.cclasstrib.publicacao})` : ""}`)],
    [celula("Anexos de bens"), celula(`LC 214/2025, texto compilado do Planalto (${versoes.lc214.arquivo}, importado em ${versoes.lc214.importadaEm.slice(0, 10)})`)],
    [celula("Data da análise"), celula(dataAnalise)],
    [],
    [celula("Produtos", true), celula(total.total, true)],
    [celula("NCM em algum anexo da LC 214"), celula(total.emAnexo)],
    [celula("Classificação confere"), celula(total.confere)],
    [celula("Classificação diverge"), celula(total.diverge)],
    [celula("Em revisão (anexo só para produto ou uso específico)"), celula(total.revisar)],
    [celula("   " + ROTULO_DECISAO_IBS_CBS.aceito), celula(total.aceito)],
    [celula("   " + ROTULO_DECISAO_IBS_CBS.mantido), celula(total.mantido)],
    [celula("   " + ROTULO_DECISAO_IBS_CBS.pendente), celula(total.pendente)],
    [celula("Sem NCM válido (não classificados)"), celula(total.semNcm)],
    [],
    [
      celula(
        "A redução da LC 214 depende do NCM e do produto: nos anexos de dispositivos médicos, acessibilidade, nutrição e insumos agropecuários vale só para esse uso; nos demais, a descrição do item precisa corresponder ao produto (ex.: \"Água sanitária\" no 3808.94.19).",
      ),
    ],
    [celula("As alíquotas de referência (%IBS UF, %IBS Mun., %CBS) não são alteradas por este relatório.")],
  ];

  const cabecalho = (titulos: string[]) => titulos.map((t) => celula(t, true));
  const produtos: Celula[][] = [
    cabecalho([
      "PRO_COD", "PRO_NOME", "NCM", "Descrição oficial do NCM", "CST atual", "cClassTrib atual",
      "Itens da LC 214 para o NCM", "Restrição", "cClassTrib proposto", "cClassTrib do fornecedor",
      "Situação", "Motivo", "Decisão", "cClassTrib aplicado",
    ]),
    ...linhas.map((l) => [
      celula(l.codigo),
      celula(l.nome),
      celula(l.ncm ?? l.ncmOriginal),
      celula(l.caminho),
      celula(l.cst),
      celula(descreverClassTrib(l.atual) ?? l.cClassTrib),
      celula(descreverOpcoes(l) || null),
      celula(descreverRestricoes(l) || null),
      celula(descreverClassTrib(l.esperado)),
      celula(l.fornecedor ? `${l.fornecedor.cClassTrib} (${l.fornecedor.nome}, NF ${l.fornecedor.nota})` : null),
      celula(ROTULO_SITUACAO_IBS_CBS[l.situacao]),
      celula(l.motivo),
      celula(l.situacao === "diverge" || l.situacao === "revisar" ? ROTULO_DECISAO_IBS_CBS[l.decisao ?? "pendente"] : null),
      celula(l.decisao === "aceito" ? descreverClassTrib(l.escolhido) : null),
    ]),
  ];

  const ordem: Record<SituacaoIbsCbs, number> = { diverge: 0, revisar: 1, confere: 2, sem_ncm: 3 };
  const revisao: Celula[][] = [
    cabecalho([
      "PRO_COD", "PRO_NOME", "NCM", "Descrição oficial do NCM", "cClassTrib atual", "Situação",
      "Itens da LC 214 (anexo, item e descrição)", "Restrição", "cClassTrib proposto",
      "cClassTrib do fornecedor", "Motivo", "Decisão", "cClassTrib aplicado",
    ]),
    ...linhas
      .filter((l) => l.situacao === "diverge" || l.situacao === "revisar")
      .sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.nome.localeCompare(b.nome))
      .map((l) => [
        celula(l.codigo),
        celula(l.nome),
        celula(l.ncm),
        celula(l.caminho),
        celula(descreverClassTrib(l.atual) ?? l.cClassTrib),
        celula(ROTULO_SITUACAO_IBS_CBS[l.situacao]),
        celula(descreverOpcoes(l) || null),
        celula(descreverRestricoes(l) || null),
        celula(descreverClassTrib(l.esperado)),
        celula(l.fornecedor ? `${l.fornecedor.cClassTrib} (${l.fornecedor.nome}: "${l.fornecedor.descricao}")` : null),
        celula(l.motivo),
        celula(ROTULO_DECISAO_IBS_CBS[l.decisao ?? "pendente"]),
        celula(l.decisao === "aceito" ? descreverClassTrib(l.escolhido) : null),
      ]),
  ];

  // Só as aplicadas que mudam algo; códigos em texto (zeros à esquerda) e
  // reduções em percentual cheio (60 ou 100), como o Siafw guarda
  const C = COLUNAS_IBS_CBS;
  const aplicadas = linhas.filter(
    (l) =>
      l.decisao === "aceito" &&
      l.escolhido &&
      (l.escolhido.codigo !== l.cClassTrib ||
        l.escolhido.cst !== l.cst ||
        (l.redIbsUf ?? 0) !== l.escolhido.pRedIbs ||
        (l.redIbsMun ?? 0) !== l.escolhido.pRedIbs ||
        (l.redCbs ?? 0) !== l.escolhido.pRedCbs),
  );
  const siafw: Celula[][] = [
    cabecalho([C.codigo, C.cst, C.cClassTrib, C.redIbsUf, C.redIbsMun, C.redCbs]),
    ...aplicadas.map((l) => [
      celula(codigoSiafw(l.codigo)),
      celula(l.escolhido!.cst),
      celula(l.escolhido!.codigo),
      { value: l.escolhido!.pRedIbs },
      { value: l.escolhido!.pRedIbs },
      { value: l.escolhido!.pRedCbs },
    ]),
  ];

  return { resumo, produtos, revisao, siafw, total };
}
