// @vitest-environment node

import {
  aceitavelEmLoteIbsCbs,
  cClassTribDoAnexo,
  classificarIbsCbs,
  contarIbsCbs,
  extrairProdutosIbsCbs,
  itensLc214DoNcm,
  montarRelatorioIbsCbs,
  type ClassTrib,
  type ItemLc214,
  type LinhaIbsCbs,
} from "~/utils/ibscbs";

const ct = (codigo: string, nome: string, red: number, anexo: number | null, nfce = true): ClassTrib => ({
  codigo,
  cst: codigo.slice(0, 3),
  nome,
  pRedIbs: red,
  pRedCbs: red,
  anexo,
  nfe: true,
  nfce,
});
const TABELA = [
  ct("000001", "Tributação integral", 0, null),
  ct("200005", "Dispositivos médicos para órgãos públicos", 100, 4, false),
  ct("200030", "Dispositivos médicos (Anexo IV)", 60, 4),
  ct("200035", "Higiene pessoal e limpeza (Anexo VIII)", 60, 8),
  ct("200014", "Hortícolas, frutas e ovos (Anexo XV)", 100, 15),
  ct("410001", "Bonificações", 0, null),
];

const item = (anexo: number, n: string, descricao: string, ncms: string[], extra: Partial<ItemLc214> = {}): ItemLc214 => ({
  anexo,
  item: n,
  tituloAnexo: "ANEXO",
  grupo: null,
  descricao,
  ncms,
  excecoes: [],
  finalidade: null,
  restricao: [],
  ...extra,
});
const ITENS = [
  item(8, "4", "Papel higiênico do código 4818.10.00 da NCM/SH", ["48181000"]),
  item(8, "5", "Água sanitária classificada no código 3808.94.19", ["38089419"], { restricao: ["água", "sanitária"] }),
  item(4, "49", "Reagentes de diagnóstico", ["382219"], { finalidade: "dispositivos médicos" }),
  item(15, "2", "Produtos hortícolas", ["0709"], { excecoes: ["07095"] }),
];

const produto = (ncm: string | null, cClassTrib: string | null, cst = cClassTrib?.slice(0, 3) ?? null) => ({
  ncm,
  cst,
  cClassTrib,
  redIbsUf: null,
  redIbsMun: null,
  redCbs: null,
});

describe("extrairProdutosIbsCbs()", () => {
  test("Lê pelo cabeçalho e devolve os zeros que o Excel apagou", () => {
    const { produtos, temReducoes, erro } = extrairProdutosIbsCbs([
      ["PRO_COD", "PRO_NOME", "PRO_REF", "PRO_CF", "PRO_ST_IBS_CBS", "PRO_CLAS_IBS_CBS", "PRO_SAI_REF_CBS_RED"],
      [10, "CLORO 10 KG", null, 38089419, 0, 1, 0],
      [11, "PAPEL HIGIENICO", "PH-1", "48181000", 200, 200035, 60],
    ]);
    expect(erro).toBeNull();
    expect(temReducoes).toBe(true);
    expect(produtos[0]).toEqual({
      linha: 2,
      codigo: "10",
      nome: "CLORO 10 KG",
      ref: "",
      ncm: "38089419",
      cst: "000",
      cClassTrib: "000001",
      redIbsUf: null,
      redIbsMun: null,
      redCbs: 0,
    });
    expect(produtos[1]).toMatchObject({ ref: "PH-1", cst: "200", cClassTrib: "200035", redCbs: 60 });
  });

  test("Sem as colunas de IBS/CBS, aponta o que falta", () => {
    expect(extrairProdutosIbsCbs([["PRO_COD", "PRO_NOME", "PRO_CF"]]).erro).toBe(
      "Coluna(s) não encontrada(s) na primeira linha: PRO_ST_IBS_CBS, PRO_CLAS_IBS_CBS",
    );
  });
});

describe("Anexo → cClassTrib e itens do NCM", () => {
  test("cClassTribDoAnexo() fica com o código de venda (NF-e e NFC-e)", () => {
    expect(cClassTribDoAnexo(4, TABELA)?.codigo).toBe("200030");
    expect(cClassTribDoAnexo(9, TABELA)).toBeNull();
  });

  test("itensLc214DoNcm() respeita as exceções do item", () => {
    expect(itensLc214DoNcm("07093000", ITENS).map((i) => i.item)).toEqual(["2"]);
    expect(itensLc214DoNcm("07095100", ITENS)).toEqual([]);
  });
});

describe("classificarIbsCbs()", () => {
  test("NCM fora dos anexos com 000001: confere", () => {
    expect(classificarIbsCbs(produto("84819090", "000001"), ITENS, TABELA)).toMatchObject({
      situacao: "confere",
      esperado: { codigo: "000001" },
      opcoes: [],
    });
  });

  test("Item sem restrição: propõe o cClassTrib do anexo (aceitável em lote)", () => {
    expect(classificarIbsCbs(produto("48181000", "000001"), ITENS, TABELA)).toMatchObject({
      situacao: "diverge",
      esperado: { codigo: "200035", pRedIbs: 60 },
      restrito: false,
      motivo: "NCM no Anexo VIII da LC 214 (item 4)",
    });
  });

  test("Item com restrição de descrição ou de uso: revisar, sem proposta", () => {
    const cloro = classificarIbsCbs(produto("38089419", "000001"), ITENS, TABELA);
    expect(cloro).toMatchObject({ situacao: "revisar", esperado: null });
    expect(cloro.opcoes.map((o) => [o.classTrib.codigo, o.restrito])).toEqual([["200035", true]]);

    const reagente = classificarIbsCbs(produto("38221990", "200030"), ITENS, TABELA);
    expect(reagente.situacao).toBe("revisar");
    expect(reagente.motivo).toContain("A redução cadastrada (200030) vale só para produtos ou usos específicos");
  });

  test("Redução cadastrada fora dos anexos: volta para 000001", () => {
    expect(classificarIbsCbs(produto("84819090", "200035"), ITENS, TABELA)).toMatchObject({
      situacao: "diverge",
      esperado: { codigo: "000001" },
      motivo: "NCM fora dos anexos da LC 214: o cClassTrib 200035 (Anexo VIII) não se aplica",
    });
  });

  test("Classificação de operação que não depende do NCM: revisar", () => {
    expect(classificarIbsCbs(produto("84819090", "410001"), ITENS, TABELA)).toMatchObject({
      situacao: "revisar",
      motivo: "cClassTrib 410001 (Bonificações) não depende do NCM: confira",
    });
  });

  test("Código inexistente, vazio, CST errado e redução cadastrada errada", () => {
    expect(classificarIbsCbs(produto("84819090", "999999"), ITENS, TABELA).motivo).toBe(
      "cClassTrib 999999 não existe na tabela vigente",
    );
    expect(classificarIbsCbs(produto("84819090", null), ITENS, TABELA).motivo).toBe("cClassTrib vazio");
    expect(classificarIbsCbs(produto("84819090", "000001", "200"), ITENS, TABELA).motivo).toBe(
      "CST ou redução cadastrada não confere com o cClassTrib",
    );
    const semReducao = { ...produto("48181000", "200035"), redIbsUf: 0, redIbsMun: 0, redCbs: 0 };
    expect(classificarIbsCbs(semReducao, ITENS, TABELA, true).situacao).toBe("diverge");
    const comReducao = { ...semReducao, redIbsUf: 60, redIbsMun: 60, redCbs: 60 };
    expect(classificarIbsCbs(comReducao, ITENS, TABELA, true).situacao).toBe("confere");
  });

  test("Sem NCM válido", () => {
    expect(classificarIbsCbs(produto(null, "000001"), ITENS, TABELA).situacao).toBe("sem_ncm");
  });
});

describe("Relatório", () => {
  const linha = (codigo: string, nome: string, ncm: string, cClassTrib: string, extra: Partial<LinhaIbsCbs> = {}): LinhaIbsCbs => ({
    codigo,
    nome,
    ncmOriginal: ncm,
    ncm,
    caminho: `Oficial ${ncm}`,
    ...produto(ncm, cClassTrib),
    fornecedor: null,
    decisao: null,
    escolhido: null,
    ...classificarIbsCbs(produto(ncm, cClassTrib), ITENS, TABELA),
    ...extra,
  });
  const PAPEL = TABELA[3];
  const linhas = [
    linha("11", "PAPEL HIGIENICO", "48181000", "000001", { decisao: "aceito", escolhido: PAPEL }),
    linha("10", "CLORO 10 KG", "38089419", "000001", {
      decisao: "mantido",
      fornecedor: { nome: "HIDROAZUL", cClassTrib: "000001", descricao: "CLORO", nota: 150 },
    }),
    linha("12", "REAGENTE PH", "38221990", "000001"),
    linha("13", "BOMBA", "84137080", "000001"),
  ];
  const versoes = {
    cclasstrib: { versao: "1.71", publicacao: "2026-09-01" },
    lc214: { arquivo: "lcp214.htm", importadaEm: "2026-11-12T13:00:00.000Z" },
  };

  test("Contagem e lote", () => {
    expect(contarIbsCbs(linhas)).toEqual({
      total: 4, confere: 1, diverge: 1, revisar: 2, semNcm: 0, emAnexo: 3,
      aceito: 1, mantido: 1, pendente: 1,
    });
    expect(linhas.filter(aceitavelEmLoteIbsCbs)).toEqual([]);
    expect(aceitavelEmLoteIbsCbs({ ...linhas[0], decisao: null })).toBe(true);
  });

  test("Quatro abas; Para o Siafw só com as aplicadas, códigos em texto e reduções cheias", () => {
    const r = montarRelatorioIbsCbs(linhas, versoes, "12/11/2026 10:00");
    const valores = (aba: any[][]) => aba.map((l) => l.map((c) => c?.value ?? null));

    expect(valores(r.resumo)).toContainEqual(["Tabela cClassTrib", "Portal da NF-e, versão 1.71 (2026-09-01)"]);
    expect(valores(r.resumo)).toContainEqual(["Em revisão (anexo só para produto ou uso específico)", 2]);
    expect(valores(r.produtos)[2]).toEqual([
      "10", "CLORO 10 KG", "38089419", "Oficial 38089419", "000", "000001 - Tributação integral",
      "200035: Anexo VIII item 5 - Água sanitária classificada no código 3808.94.19",
      "confira: água, sanitária", null, "000001 (HIDROAZUL, NF 150)", "Revisar",
      "NCM em anexo da LC 214 só para produtos ou usos específicos: confira", "Mantida (sem alteração)", null,
    ]);
    // revisão: diverge primeiro, depois revisar
    expect(valores(r.revisao).slice(1).map((l) => l[0])).toEqual(["11", "10", "12"]);
    expect(valores(r.siafw)).toEqual([
      ["PRO_COD", "PRO_ST_IBS_CBS", "PRO_CLAS_IBS_CBS", "PRO_SAI_REF_IBSUF_RED", "PRO_SAI_REF_IBSMUN_RED", "PRO_SAI_REF_CBS_RED"],
      [11, "200", "200035", 60, 60, 60],
    ]);
  });
});
