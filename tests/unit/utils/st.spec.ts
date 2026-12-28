// @vitest-environment node

import {
  aceitavelEmLote,
  classificarIcms,
  contarIcms,
  extrairProdutosIcms,
  formatarTributacao,
  itensDoNcm,
  montarRelatorioIcms,
  type ItemAnexo,
  type LinhaIcms,
} from "~/utils/st";

const item = (n: string, ncms: string[], descricao: string, restricao: string[] = []): ItemAnexo => ({
  item: n,
  segmento: "MATERIAIS DE CONSTRUÇÃO",
  cest: `10.${n.replace(".", "")}.00`,
  ncmTexto: ncms.join(" e "),
  ncms,
  descricao,
  restricao,
  acordos: null,
  mvaAjustada: null,
  mvaOriginal: "35%",
});

const ANEXO = [
  item("8.6", ["3917"], "Tubos de plásticos, para uso na construção", ["construção"]),
  item("8.20", ["39269"], "Outras obras de plástico, para uso na construção", ["construção"]),
  item("9.16", ["3926909"], "Contraceptivos (DIU)", ["contraceptivos"]),
  item("8.79", ["8481"], "Torneiras, válvulas e dispositivos semelhantes"),
];

const SIMPLES = { cfop: true, aliquota: false };
const NORMAL = { cfop: false, aliquota: true };
const produto = (ncm: string | null, tributacao: number | null, cfop: string | null = null) => ({
  ncm,
  tributacao,
  cfop,
  aliquota: null,
});

describe("extrairProdutosIcms()", () => {
  const rows = [
    ["PRO_COD", "PRO_NOME", "PRO_ST2", "PRO_CF", "CFOP_CODSN", "PRO_CSO"],
    [324, "DESVIADOR", 0, "84819090", null, 102],
    [33, "AREIA FILTRO", 0, 25051000, "5.102", 500],
    [null, null, null, null, null, null],
  ];

  test("Simples: lê pelo cabeçalho PRO_CSO e o CFOP_CODSN opcional", () => {
    const { produtos, colunas, erro } = extrairProdutosIcms(rows, "simples");
    expect(erro).toBeNull();
    expect(colunas).toEqual({ cfop: true, aliquota: false });
    expect(produtos).toEqual([
      { linha: 2, codigo: "324", nome: "DESVIADOR", ncm: "84819090", tributacao: 102, cfop: null, aliquota: null },
      { linha: 3, codigo: "33", nome: "AREIA FILTRO", ncm: "25051000", tributacao: 500, cfop: "5.102", aliquota: null },
    ]);
  });

  test("Normal: usa PRO_ST2; sem PRO_ICMS a alíquota fica de fora", () => {
    const { produtos, colunas } = extrairProdutosIcms(rows, "normal");
    expect(colunas).toEqual({ cfop: false, aliquota: false });
    expect(produtos.map((p) => p.tributacao)).toEqual([0, 0]);
  });

  test("Sem a coluna do regime, aponta o que falta", () => {
    expect(extrairProdutosIcms([["PRO_COD", "PRO_NOME", "PRO_CF"]], "normal").erro).toBe(
      "Coluna(s) não encontrada(s) na primeira linha: PRO_ST2",
    );
  });
});

describe("itensDoNcm()", () => {
  test("Casa pelo prefixo, do código mais específico ao mais geral", () => {
    expect(itensDoNcm("39269090", ANEXO).map((i) => i.item)).toEqual(["9.16", "8.20"]);
    expect(itensDoNcm("28281000", ANEXO)).toEqual([]);
  });
});

describe("classificarIcms() — Simples Nacional", () => {
  test("NCM no anexo com CSOSN 102: diverge, espera 500 e CFOP 5.405", () => {
    const r = classificarIcms(produto("84819090", 102, "5.102"), ANEXO, "simples", SIMPLES);
    expect(r).toMatchObject({
      situacao: "diverge",
      naSt: true,
      restrito: false,
      esperado: { tributacao: 500, cfop: "5.405", aliquota: null },
      motivo: "NCM no Anexo 1, tributação sem ST",
    });
  });

  test("Todos os itens do NCM com restrição: divergência restrita (decisão manual)", () => {
    const r = classificarIcms(produto("39269090", 102), ANEXO, "simples", SIMPLES);
    expect(r).toMatchObject({ situacao: "diverge", restrito: true });
    expect(r.itens.map((i) => i.item)).toEqual(["9.16", "8.20"]);
    // CFOP vazio continua vazio
    expect(r.esperado!.cfop).toBeNull();
  });

  test("NCM fora do anexo com CSOSN 500: diverge, espera 102 e 5.102", () => {
    expect(classificarIcms(produto("25051000", 500, "5.405"), ANEXO, "simples", SIMPLES)).toMatchObject({
      situacao: "diverge",
      naSt: false,
      restrito: false,
      esperado: { tributacao: 102, cfop: "5.102" },
    });
  });

  test("Tributação certa: confere (CSOSN 202 e 300 também)", () => {
    expect(classificarIcms(produto("84819090", 500), ANEXO, "simples", SIMPLES).situacao).toBe("confere");
    expect(classificarIcms(produto("84819090", 202), ANEXO, "simples", SIMPLES).situacao).toBe("confere");
    expect(classificarIcms(produto("25051000", 300), ANEXO, "simples", SIMPLES).situacao).toBe("confere");
  });

  test("CSOSN certo com CFOP do outro lado: diverge só no CFOP", () => {
    expect(classificarIcms(produto("84819090", 500, "6.102"), ANEXO, "simples", SIMPLES)).toMatchObject({
      situacao: "diverge",
      esperado: { tributacao: 500, cfop: "6.404" },
      motivo: "CFOP 6.102 incompatível com ST",
    });
  });

  test("Sem NCM válido ou sem CSOSN", () => {
    expect(classificarIcms(produto(null, 102), ANEXO, "simples", SIMPLES).situacao).toBe("sem_ncm");
    expect(classificarIcms(produto("84819090", null), ANEXO, "simples", SIMPLES)).toMatchObject({
      situacao: "diverge",
      motivo: "PRO_CSO vazio",
      esperado: { tributacao: 500 },
    });
  });
});

describe("classificarIcms() — regime normal", () => {
  test("Preserva a origem do CST e zera a alíquota na ST", () => {
    // 520 = origem 5, CST 20 (sem ST)
    expect(classificarIcms(produto("84819090", 520), ANEXO, "normal", NORMAL)).toMatchObject({
      situacao: "diverge",
      esperado: { tributacao: 560, aliquota: 0, cfop: null },
    });
  });

  test("CST 10 fora do anexo: volta para 00 com a alíquota interna", () => {
    expect(classificarIcms(produto("25051000", 10), ANEXO, "normal", NORMAL)).toMatchObject({
      esperado: { tributacao: 0, aliquota: 20.5 },
    });
  });

  test("CST 40 (isenta) fora da ST e CST 60 na ST conferem", () => {
    expect(classificarIcms(produto("25051000", 40), ANEXO, "normal", NORMAL).situacao).toBe("confere");
    expect(classificarIcms(produto("84819090", 160), ANEXO, "normal", NORMAL).situacao).toBe("confere");
  });

  test("formatarTributacao() mostra o CST com 3 dígitos", () => {
    expect(formatarTributacao(10, "normal")).toBe("010");
    expect(formatarTributacao(500, "simples")).toBe("500");
    expect(formatarTributacao(null, "normal")).toBe("—");
  });
});

describe("Relatório", () => {
  const linha = (codigo: string, nome: string, ncm: string | null, tributacao: number | null, cfop: string | null, decisao: LinhaIcms["decisao"] = null): LinhaIcms => ({
    codigo,
    nome,
    ncmOriginal: ncm ?? "123",
    ncm,
    caminho: ncm ? `Oficial ${ncm}` : null,
    tributacao,
    cfop,
    aliquota: null,
    decisao,
    ...classificarIcms({ ncm, tributacao, cfop, aliquota: null }, ANEXO, "simples", SIMPLES),
  });

  const linhas = [
    linha("324", "DESVIADOR", "84819090", 102, "5.102", "aceito"),
    linha("10", "MANGUEIRA", "39173900", 102, null),
    linha("11", "CURVA PVC", "39174000", 102, null, "mantido"),
    linha("33", "AREIA FILTRO", "25051000", 102, null),
    linha("99", "SEM NCM", null, 102, null),
  ];
  const versao = {
    uf: "BA",
    vigencia: "REDAÇÃO VIGENTE ANO 2026",
    ato: "Modificações: Decreto 24.540/26",
    foraDaComparacao: ["Item 1.1"],
  };

  test("Contagem e divergências que podem ser aceitas em lote", () => {
    expect(contarIcms(linhas)).toEqual({
      total: 5,
      naSt: 3,
      confere: 1,
      diverge: 3,
      semNcm: 1,
      restritas: 2,
      aceito: 1,
      mantido: 1,
      pendente: 1,
    });
    // restrita pendente não entra no lote; a aceita também não
    expect(linhas.filter(aceitavelEmLote)).toEqual([]);
    expect(aceitavelEmLote({ ...linhas[0], decisao: null })).toBe(true);
  });

  test("Quatro abas; Para o Siafw só com as aceitas, nas colunas do Siafw", () => {
    const r = montarRelatorioIcms(linhas, versao, "simples", SIMPLES, "12/11/2026 09:00");
    const valores = (aba: any[][]) => aba.map((l) => l.map((c) => c?.value ?? null));

    expect(valores(r.resumo)).toContainEqual(["Redação", "REDAÇÃO VIGENTE ANO 2026"]);
    expect(valores(r.resumo)).toContainEqual(["   com restrição de descrição (decisão manual)", 2]);
    expect(valores(r.resumo).flat()).toContain(
      "Fora da comparação (o anexo remete a outro anexo, sem NCM): Item 1.1",
    );

    expect(r.produtos).toHaveLength(6);
    expect(valores(r.produtos)[2]).toEqual([
      "10", "MANGUEIRA", "39173900", "Oficial 39173900", "Sim", "8.6 (CEST 10.86.00)",
      "8.6: Tubos de plásticos, para uso na construção", "8.6: construção",
      "102", null, "500", null, "Diverge", "NCM no Anexo 1, tributação sem ST", "Pendente",
    ]);

    // divergências: sem restrição primeiro
    expect(valores(r.divergencias).slice(1).map((l) => l[0])).toEqual(["324", "11", "10"]);
    expect(valores(r.divergencias)[1][7]).toBe("Sem restrição");

    expect(valores(r.siafw)).toEqual([
      ["PRO_COD", "PRO_CSO", "CFOP_CODSN"],
      [324, "500", "5.405"],
    ]);
  });
});
