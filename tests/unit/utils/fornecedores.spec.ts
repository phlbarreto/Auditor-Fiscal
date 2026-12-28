// @vitest-environment node

import {
  buscarReferencia,
  montarIndice,
  palavras,
  type ItemFornecedor,
} from "~/utils/fornecedores";

// Catálogo sintético no formato real (casos vistos na calibração)
const ACQUA = { doc: "11111111000111", nome: "ACQUAMAX INDUSTRIA E COMERCIO LTDA" };
const LIMPA = { doc: "22222222000122", nome: "LIMPAFACIL DO BRASIL LTDA" };
const DOSA = { doc: "33333333000133", nome: "DOSATEC IND COM LTDA" };

let seq = 0;
const item = (
  f: { doc: string; nome: string },
  descricao: string,
  ncm: string,
  extra: Partial<ItemFornecedor> = {},
): ItemFornecedor => ({
  fornecedorDocumento: f.doc,
  fornecedorNome: f.nome,
  codigo: `C${++seq}`,
  descricao,
  ncm,
  notas: 1,
  ultimaNota: 100 + seq,
  ultimaEmissao: "2026-06-25T17:57:00.000Z",
  ...extra,
});

const itens: ItemFornecedor[] = [
  item(ACQUA, "ALGICIDA CHOQUE ACQUAMAX FR 5L CX C/ 4UN", "38089999"),
  item(ACQUA, "ELIMINADOR DE OLEOSIDADE ACQUAMAX FR 1L CX C/ 20UN", "34025000", { notas: 3 }),
  item(ACQUA, "SULFATO DE ALUMINIO ACQUAMAX SC 25KG", "28332200"),
  item(ACQUA, "CLORO MULTI-ACAO BD 10KG", "38089419"),
  item(ACQUA, "ALGICIDA MULTIACAO ACQUAMAX FR 1L CX C/ 20UN", "38089999"),
  item(LIMPA, "ALGICIDA DE CHOQUE 5 L - CX C/ 4 UN", "38089349", { codigo: "LF-0099" }),
  item(LIMPA, "LIMPA BORDAS 1 L - CX C/ 20 UN", "34029039"),
  item(DOSA, "B.DOSADORA DOSATEC V-10 P4 220V", "84135090"),
];
const indice = montarIndice(itens);

describe("palavras()", () => {
  test("Sem acento, caixa alta, sem medidas e sem palavras de embalagem", () => {
    expect(palavras("Algicida de Choque 5 L - CX c/ 4UN Ação")).toEqual(["ALGICIDA", "CHOQUE", "ACAO"]);
  });
});

describe("montarIndice()", () => {
  test("Aprende a marca pelo nome do fornecedor e pelas palavras exclusivas dos itens", () => {
    expect([...indice.marcas.get(ACQUA.doc)!]).toContain("ACQUAMAX");
    expect([...indice.marcas.get(LIMPA.doc)!]).toEqual(["LIMPAFACIL"]);
    expect([...indice.marcas.get(DOSA.doc)!]).toEqual(["DOSATEC"]);
  });
});

describe("buscarReferencia()", () => {
  test("Mesmo produto de outra embalagem e da mesma marca: alta confiança", () => {
    const r = buscarReferencia(indice, { nome: "ELIMINADOR DE OLEOSIDADE 1 LT - ACQUAMAX" });
    expect(r).toMatchObject({
      ncm: "34025000",
      confianca: "alta",
      criterio: "descricao",
      fornecedorNome: ACQUA.nome,
      notas: 3,
    });
  });

  test("Abreviação com ponto não atrapalha (B.DOSADORA × BOMBA DOSADORA)", () => {
    const r = buscarReferencia(indice, { nome: "BOMBA DOSADORA V-10 P4 220V - DOSATEC" });
    expect(r).toMatchObject({ ncm: "84135090", fornecedorDocumento: DOSA.doc });
  });

  test("Palavras juntas ou separadas (MULTI ACAO × MULTI-ACAO)", () => {
    const r = buscarReferencia(indice, { nome: "CLORO MULTI ACAO 10 KG - ACQUAMAX" });
    expect(r?.ncm).toBe("38089419");
  });

  test("A marca restringe a busca ao fornecedor dela", () => {
    // o algicida da LIMPAFACIL é igualmente parecido, mas é de outra marca
    const r = buscarReferencia(indice, { nome: "ALGICIDA DE CHOQUE 1 L - ACQUAMAX" });
    expect(r).toMatchObject({ ncm: "38089999", fornecedorDocumento: ACQUA.doc });
  });

  test("Sem marca conhecida a confiança fica no máximo média", () => {
    const r = buscarReferencia(indice, { nome: "OUTRAMARCA ALGICIDA CHOQUE 5 LT" });
    expect(r).not.toBeNull();
    expect(r!.confianca).not.toBe("alta");
  });

  test("Empate entre NCMs diferentes rebaixa a confiança", () => {
    const empatado = montarIndice([
      item(ACQUA, "PASTILHA ACQUAMAX TRICLORO 200G", "38089419"),
      item(ACQUA, "PASTILHA ACQUAMAX TRICLORO 1KG", "29336921"),
    ]);
    const r = buscarReferencia(empatado, { nome: "PASTILHA TRICLORO - ACQUAMAX" });
    expect(r!.confianca).toBe("media");
  });

  test("PRO_REF igual ao código no fornecedor: casa pela referência", () => {
    const r = buscarReferencia(indice, { nome: "ALGICIDA CHOQUE LIMPAFACIL 5L", ref: " lf-0099 " });
    expect(r).toMatchObject({ ncm: "38089349", criterio: "referencia", confianca: "alta", codigo: "LF-0099" });
  });

  test("PRO_REF igual mas descrição diferente: confiança média", () => {
    const r = buscarReferencia(indice, { nome: "MANGUEIRA AZUL", ref: "LF-0099" });
    expect(r).toMatchObject({ criterio: "referencia", confianca: "media" });
  });

  test("Referência curta é ignorada (evita colisão de códigos como 1, 10)", () => {
    const curto = montarIndice([item(LIMPA, "LIMPA BORDAS", "34029039", { codigo: "10" })]);
    expect(buscarReferencia(curto, { nome: "TUBO", ref: "10" })).toBeNull();
  });

  test("Produto sem nada parecido não tem referência", () => {
    expect(buscarReferencia(indice, { nome: "ESCADA INOX 3 DEGRAUS" })).toBeNull();
    expect(buscarReferencia(indice, { nome: "" })).toBeNull();
  });
});
