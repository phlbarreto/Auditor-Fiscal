// @vitest-environment node

import {
  REGRAS,
  classificarNcm,
  contarSituacoes,
  extrairProdutos,
  montarRelatorio,
  type LinhaRelatorio,
} from "~/utils/ncm";

// Recorte da Tabela NCM oficial (códigos de 8 dígitos vigentes → caminho)
const tabela = new Map<string, string>([
  ["02011000", "Carnes de animais da espécie bovina, frescas ou refrigeradas > Carcaças e meias-carcaças"],
  ["28363000", "Carbonatos > Hidrogenocarbonato (bicarbonato) de sódio"],
  ["38089999", "Inseticidas, rodenticidas, fungicidas... > Outros > Outros"],
  ["39172900", "Tubos e seus acessórios, de plástico > De outro plástico"],
  ["39173900", "Tubos e seus acessórios, de plástico > Outros"],
  ["39174090", "Tubos e seus acessórios, de plástico > Acessórios > Outros"],
  ["84137080", "Bombas para líquidos > Outras bombas centrífugas > Outras"],
  ["95069100", "Artigos para cultura física > Outros > Artigos e equipamentos para cultura física"],
  ["95069900", "Artigos para cultura física > Outros > Outros"],
]);

describe("classificarNcm()", () => {
  test("NCM existente e vigente é válido", () => {
    expect(classificarNcm(84137080, tabela)).toMatchObject({
      situacao: "valido",
      ncm: "84137080",
      regra: null,
      caminho: tabela.get("84137080"),
      candidatos: [],
    });
  });

  test("Aceita NCM com pontuação", () => {
    expect(classificarNcm("8413.70.80", tabela)).toMatchObject({
      situacao: "valido",
      ncm: "84137080",
      ncmOriginal: "8413.70.80",
    });
  });

  test("Zero à esquerda apagado pelo Excel é corrigido automaticamente", () => {
    expect(classificarNcm(2011000, tabela)).toMatchObject({
      situacao: "corrigido_auto",
      ncm: "02011000",
      regra: REGRAS.zeroEsquerda,
    });
  });

  test.each([
    ["283630000", "28363000", REGRAS.digitosFim],
    ["3808999999", "38089999", REGRAS.digitosFim],
    ["391774090", "39174090", REGRAS.digitoAMais],
    ["3917090", "39174090", REGRAS.digitoFaltando],
    ["84137081", "84137080", REGRAS.digitoTrocado],
  ])("%s com uma única correção na mesma posição → %s (%s)", (original, esperado, regra) => {
    expect(classificarNcm(original, tabela)).toMatchObject({
      situacao: "corrigido_auto",
      ncm: esperado,
      regra,
      caminho: tabela.get(esperado),
    });
  });

  test("Mais de uma correção possível fica pendente com os candidatos", () => {
    const r = classificarNcm(39175900, tabela);
    expect(r.situacao).toBe("invalido");
    expect(r.ncm).toBeNull();
    expect(r.candidatos.map((c) => c.codigo)).toEqual(["39172900", "39173900"]);
    expect(r.candidatos[0]).toMatchObject({ regra: REGRAS.digitoTrocado, caminho: expect.any(String) });
  });

  test("Candidatos da mesma subposição (6 dígitos) vêm primeiro", () => {
    const r = classificarNcm(9506900, tabela);
    expect(r.situacao).toBe("invalido");
    expect(r.candidatos.map((c) => c.codigo)).toEqual(["95069100", "95069900"]);
  });

  test("Não corrige sozinho para outra posição (4 dígitos)", () => {
    // 84137080 está a uma troca de 84137081, mas o original é de outra posição
    const r = classificarNcm(94137080, tabela);
    expect(r.situacao).toBe("invalido");
    expect(r.candidatos.map((c) => c.codigo)).toEqual(["84137080"]);
  });

  test("Sem correção possível fica pendente sem candidatos", () => {
    expect(classificarNcm(12345678, tabela)).toMatchObject({
      situacao: "invalido",
      ncm: null,
      candidatos: [],
      regra: "NCM inexistente: nenhuma correção por digitação",
    });
  });

  test.each([[null], [undefined], [""], ["sem número"]])("NCM vazio (%j) fica pendente", (valor) => {
    expect(classificarNcm(valor, tabela)).toMatchObject({
      situacao: "invalido",
      regra: "NCM não informado",
    });
  });

  test("NCM curto demais informa a quantidade de dígitos", () => {
    expect(classificarNcm("3917", tabela).regra).toBe("NCM com 4 dígitos");
  });
});

describe("extrairProdutos()", () => {
  test("Lê as colunas pelo cabeçalho, em qualquer ordem e caixa", () => {
    const rows = [
      ["pro_cf", "PRO_ST2", "PRO_NOME", "PRO_COD"],
      [38089999, 0, "ALGICIDA 1 L", 1],
      [null, null, null, null],
      ["02011000", 0, "  CARNE  ", 2],
    ];
    expect(extrairProdutos(rows)).toEqual({
      erro: null,
      produtos: [
        { linha: 2, codigo: "1", nome: "ALGICIDA 1 L", ncm: "38089999" },
        { linha: 4, codigo: "2", nome: "CARNE", ncm: "02011000" },
      ],
    });
  });

  test("Informa as colunas que faltam", () => {
    expect(extrairProdutos([["PRO_COD", "DESCRICAO"]])).toEqual({
      produtos: [],
      erro: "Coluna(s) não encontrada(s) na primeira linha: PRO_NOME, PRO_CF",
    });
  });

  test("Planilha vazia", () => {
    expect(extrairProdutos([]).erro).toContain("PRO_COD");
  });
});

describe("montarRelatorio()", () => {
  const linhas: LinhaRelatorio[] = [
    { codigo: "1", nome: "A", ncmOriginal: "84137080", situacao: "valido", ncm: "84137080", regra: null, caminho: "x" },
    { codigo: "2", nome: "B", ncmOriginal: "2011000", situacao: "corrigido_auto", ncm: "02011000", regra: REGRAS.zeroEsquerda, caminho: "y" },
    { codigo: "3", nome: "C", ncmOriginal: "39175900", situacao: "corrigido_manual", ncm: "39173900", regra: REGRAS.manual, caminho: "z" },
    { codigo: "4", nome: "D", ncmOriginal: "1", situacao: "invalido", ncm: null, regra: "NCM com 1 dígitos", caminho: null },
  ];
  const versao = { vigencia: "Vigente em 10/11/2026", ato: "Resolução Gecex nº 926/2026" };
  const valores = (aba: any[][]) => aba.map((linha) => linha.map((c) => c?.value ?? null));

  test("Conta as situações", () => {
    expect(contarSituacoes(linhas)).toEqual({
      valido: 1,
      corrigido_auto: 1,
      corrigido_manual: 1,
      invalido: 1,
    });
  });

  test("Resumo traz a fonte, a versão da tabela e os totais", () => {
    const resumo = valores(montarRelatorio(linhas, versao, "10/11/2026 22:00").resumo);
    expect(resumo).toContainEqual(["Vigência da tabela", "Vigente em 10/11/2026"]);
    expect(resumo).toContainEqual(["Ato legal", "Resolução Gecex nº 926/2026"]);
    expect(resumo).toContainEqual(["Data da análise", "10/11/2026 22:00"]);
    expect(resumo).toContainEqual(["Pendente", 1]);
    expect(resumo).toContainEqual(["Total", 4]);
  });

  test("Aba Produtos traz todos, com NCM final vazio nos pendentes", () => {
    const produtos = valores(montarRelatorio(linhas, versao, "-").produtos);
    expect(produtos).toHaveLength(5);
    expect(produtos[2]).toEqual(["2", "B", "2011000", "Corrigido automaticamente", "02011000", REGRAS.zeroEsquerda, "y"]);
    expect(produtos[4][4]).toBeNull();
  });

  test("Aba Para o Siafw só tem os corrigidos: PRO_COD numérico e NCM em texto", () => {
    const siafw = valores(montarRelatorio(linhas, versao, "-").siafw);
    expect(siafw).toEqual([
      ["PRO_COD", "PRO_CF"],
      [2, "02011000"],
      [3, "39173900"],
    ]);
  });

  test("PRO_COD não numérico continua texto", () => {
    const comLetra = [{ ...linhas[1], codigo: "A-10" }];
    expect(valores(montarRelatorio(comLetra, versao, "-").siafw)[1]).toEqual(["A-10", "02011000"]);
  });
});
