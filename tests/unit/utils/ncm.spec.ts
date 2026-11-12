// @vitest-environment node

import {
  REGRAS,
  classificarNcm,
  compararFornecedor,
  contarFornecedor,
  contarSituacoes,
  extrairProdutos,
  montarRelatorio,
  type LinhaRelatorio,
  type ReferenciaNcm,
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
        { linha: 2, codigo: "1", nome: "ALGICIDA 1 L", ncm: "38089999", ref: "" },
        { linha: 4, codigo: "2", nome: "CARNE", ncm: "02011000", ref: "" },
      ],
    });
  });

  test("PRO_REF é opcional e lido quando existe", () => {
    const rows = [
      ["PRO_COD", "PRO_NOME", "PRO_CF", "PRO_REF"],
      [1, "ALGICIDA", 38089999, " 344031006006 "],
      [2, "CARNE", "02011000", null],
    ];
    expect(extrairProdutos(rows).produtos.map((p) => p.ref)).toEqual(["344031006006", ""]);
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
  const ref = (ncm: string, extra: Partial<ReferenciaNcm> = {}): ReferenciaNcm => ({
    ncm,
    confianca: "alta",
    pontuacao: 0.9,
    criterio: "descricao",
    fornecedorDocumento: "11222333000181",
    fornecedorNome: "FORNECEDOR",
    codigo: "F1",
    descricao: "PRODUTO NA NOTA",
    notas: 2,
    ultimaNota: 150,
    ultimaEmissao: "2026-06-25T17:57:00.000Z",
    caminho: `oficial ${ncm}`,
    vigente: true,
    ...extra,
  });
  const linha = (l: Partial<LinhaRelatorio> & Pick<LinhaRelatorio, "codigo" | "situacao" | "ncm">): LinhaRelatorio => ({
    nome: `Produto ${l.codigo}`,
    ncmOriginal: l.ncm ?? "1",
    regra: null,
    caminho: l.ncm ? `oficial ${l.ncm}` : null,
    ncmCliente: l.ncm,
    caminhoCliente: l.ncm ? `oficial ${l.ncm}` : null,
    referencia: null,
    decisao: null,
    ...l,
  });
  const linhas: LinhaRelatorio[] = [
    linha({ codigo: "1", situacao: "valido", ncm: "84137080", referencia: ref("84137080") }),
    linha({ codigo: "2", ncmOriginal: "2011000", situacao: "corrigido_auto", ncm: "02011000", regra: REGRAS.zeroEsquerda }),
    linha({ codigo: "3", ncmOriginal: "39175900", situacao: "corrigido_manual", ncm: "39173900", regra: REGRAS.manual }),
    linha({ codigo: "4", ncmOriginal: "1", situacao: "invalido", ncm: null, regra: "NCM com 1 dígitos" }),
    // divergência aceita: NCM final é o do fornecedor, o do cliente fica registrado
    linha({
      codigo: "5",
      situacao: "corrigido_fornecedor",
      ncm: "84135090",
      caminho: "oficial 84135090",
      regra: REGRAS.fornecedor,
      ncmCliente: "84137090",
      caminhoCliente: "oficial 84137090",
      referencia: ref("84135090"),
      decisao: "aceito",
    }),
    // divergência pendente, de confiança média
    linha({ codigo: "6", situacao: "valido", ncm: "28011000", referencia: ref("38221990", { confianca: "media" }) }),
    // divergência mantida, NCM do fornecedor fora da tabela
    linha({ codigo: "7", situacao: "valido", ncm: "38089999", referencia: ref("29239090", { caminho: null, vigente: false }), decisao: "mantido" }),
  ];
  const versao = { vigencia: "Vigente em 10/11/2026", ato: "Resolução Gecex nº 926/2026" };
  const base = { produtos: 106, fornecedores: 14 };
  const valores = (aba: any[][]) => aba.map((l) => l.map((c) => c?.value ?? null));

  test("Conta as situações e a comparação com os fornecedores", () => {
    expect(contarSituacoes(linhas)).toEqual({
      valido: 3,
      corrigido_auto: 1,
      corrigido_manual: 1,
      corrigido_fornecedor: 1,
      invalido: 1,
    });
    expect(contarFornecedor(linhas)).toEqual({
      comReferencia: 4,
      confere: 1,
      diverge: 3,
      aceito: 1,
      mantido: 1,
      pendente: 1,
    });
  });

  test("compararFornecedor() usa o NCM do cliente, não o final", () => {
    expect(compararFornecedor(linhas[0])).toBe("confere");
    expect(compararFornecedor(linhas[1])).toBe("sem_referencia");
    expect(compararFornecedor(linhas[4])).toBe("diverge");
  });

  test("Resumo traz a fonte, a versão da tabela, a base de fornecedores e os totais", () => {
    const resumo = valores(montarRelatorio(linhas, versao, "10/11/2026 22:00", base).resumo);
    expect(resumo).toContainEqual(["Vigência da tabela", "Vigente em 10/11/2026"]);
    expect(resumo).toContainEqual(["Ato legal", "Resolução Gecex nº 926/2026"]);
    expect(resumo).toContainEqual(["Data da análise", "10/11/2026 22:00"]);
    expect(resumo).toContainEqual(["Pendente", 1]);
    expect(resumo).toContainEqual(["Corrigido pelo fornecedor", 1]);
    expect(resumo).toContainEqual(["Total", 7]);
    expect(resumo).toContainEqual(["Base de referência", "106 produtos de 14 fornecedores"]);
    expect(resumo).toContainEqual(["Divergem do fornecedor", 3]);
    expect(resumo).toContainEqual(["   Pendente", 1]);
  });

  test("Sem notas importadas o resumo avisa", () => {
    const resumo = valores(montarRelatorio(linhas, versao, "-").resumo);
    expect(resumo).toContainEqual(["Base de referência", "Sem notas importadas"]);
  });

  test("Aba Produtos traz o NCM e a descrição oficial do fornecedor", () => {
    const produtos = valores(montarRelatorio(linhas, versao, "-").produtos);
    expect(produtos).toHaveLength(8);
    expect(produtos[0]).toContain("Descrição oficial do NCM do fornecedor");
    expect(produtos[2]).toEqual([
      "2", "Produto 2", "2011000", "Corrigido automaticamente", "02011000", REGRAS.zeroEsquerda,
      "oficial 02011000", null, null, null, "Sem referência", null,
    ]);
    expect(produtos[4][4]).toBeNull();
    expect(produtos[1].slice(7)).toEqual([
      "84137080", "oficial 84137080", "Alta", "Confere com o fornecedor",
      'FORNECEDOR — "PRODUTO NA NOTA" (NF 150; 2 notas)',
    ]);
    expect(produtos[7][8]).toBe("NCM fora da tabela vigente");
  });

  test("Aba Divergências: as duas descrições oficiais, alta confiança primeiro, com a decisão", () => {
    const div = valores(montarRelatorio(linhas, versao, "-").divergencias);
    expect(div[0].slice(0, 6)).toEqual([
      "PRO_COD", "PRO_NOME", "NCM do cliente", "Descrição oficial do NCM do cliente",
      "NCM do fornecedor", "Descrição oficial do NCM do fornecedor",
    ]);
    expect(div.slice(1).map((l) => [l[0], l[12], l[14]])).toEqual([
      ["5", "Alta", "Aceito (NCM do fornecedor)"],
      ["7", "Alta", "Mantido (NCM do cliente)"],
      ["6", "Média", "Pendente"],
    ]);
    expect(div[1].slice(2, 12)).toEqual([
      "84137090", "oficial 84137090", "84135090", "oficial 84135090", "PRODUTO NA NOTA",
      "11.222.333/0001-81", "FORNECEDOR", "F1", 2, "150 (2026-06-25)",
    ]);
    expect(div[2][5]).toBe("NCM fora da tabela vigente");
  });

  test("Aba Para o Siafw tem os corrigidos, inclusive pelo fornecedor", () => {
    const siafw = valores(montarRelatorio(linhas, versao, "-").siafw);
    expect(siafw).toEqual([
      ["PRO_COD", "PRO_CF"],
      [2, "02011000"],
      [3, "39173900"],
      [5, "84135090"],
    ]);
  });

  test("PRO_COD não numérico continua texto", () => {
    const comLetra = [{ ...linhas[1], codigo: "A-10" }];
    expect(valores(montarRelatorio(comLetra, versao, "-").siafw)[1]).toEqual(["A-10", "02011000"]);
  });
});
