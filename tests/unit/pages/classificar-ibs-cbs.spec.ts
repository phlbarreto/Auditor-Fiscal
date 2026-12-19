import { mountSuspended, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import readXlsxFile from "read-excel-file";
import writeXlsxFile from "write-excel-file";
import ClassificarIbsCbs from "~/pages/classificar-ibs-cbs.vue";

vi.mock("read-excel-file", () => ({ default: vi.fn() }));
vi.mock("write-excel-file", () => ({ default: vi.fn() }));

const ct = (codigo: string, nome: string, red: number, anexo: number | null) => ({
  codigo, cst: codigo.slice(0, 3), nome, pRedIbs: red, pRedCbs: red, anexo, nfe: true, nfce: true,
});
const item = (anexo: number, n: string, descricao: string, ncms: string[], restricao: string[] = []) => ({
  anexo, item: n, tituloAnexo: "ANEXO", grupo: null, descricao, ncms, excecoes: [], finalidade: null, restricao,
});

registerEndpoint("/api/v1/ibs-cbs/tabelas", () => ({
  versoes: {
    cclasstrib: { versao: "1.71", publicacao: "2026-09-01" },
    lc214: { arquivo: "lcp214.htm", importadaEm: "2026-11-12T13:00:00.000Z" },
  },
  tabela: [ct("000001", "Tributação integral", 0, null), ct("200035", "Higiene e limpeza (Anexo VIII)", 60, 8)],
  itens: [
    item(8, "4", "Papel higiênico", ["48181000"]),
    item(8, "5", "Água sanitária", ["38089419"], ["água", "sanitária"]),
  ],
}));
registerEndpoint("/api/v1/ncm/validar", {
  method: "POST",
  handler: () => ({
    versao: { vigencia: "Vigente", ato: "Res" },
    resultados: [
      { situacao: "valido", ncm: "48181000", caminho: "Papel higiênico" },
      { situacao: "valido", ncm: "38089419", caminho: "Desinfetantes > Outros" },
      { situacao: "valido", ncm: "84137080", caminho: "Bombas" },
    ],
  }),
});
registerEndpoint("/api/v1/ncm/referencias", {
  method: "POST",
  handler: () => ({
    base: { produtos: 1, fornecedores: 1 },
    referencias: [
      null,
      { confianca: "alta", fornecedorNome: "HIDROAZUL", cClassTrib: "000001", descricao: "CLORO", ultimaNota: 150 },
      null,
    ],
  }),
});

const PLANILHA = [
  ["PRO_COD", "PRO_NOME", "PRO_CF", "PRO_ST_IBS_CBS", "PRO_CLAS_IBS_CBS"],
  [11, "PAPEL HIGIENICO FOLHA DUPLA", "48181000", 0, 1],
  [10, "CLORO GRANULADO 10 KG", 38089419, 0, 1],
  [12, "BOMBA 1 CV", "84137080", 0, 1],
];

async function carregarPlanilha(pagina: Awaited<ReturnType<typeof mountSuspended>>) {
  vi.mocked(readXlsxFile).mockResolvedValue(PLANILHA as any);
  const input = pagina.find("input[type=file]");
  Object.defineProperty(input.element, "files", {
    value: [new File(["x"], "produtos.xlsx")],
    configurable: true,
  });
  await input.trigger("change");
  for (let i = 0; i < 5; i++) {
    await flushPromises();
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("Classificação do IBS e da CBS (/classificar-ibs-cbs)", () => {
  test("Separa divergência, revisão e conferidos, com a referência do fornecedor", async () => {
    const pagina = await mountSuspended(ClassificarIbsCbs);
    await carregarPlanilha(pagina);

    const texto = pagina.text();
    expect(texto).toContain("2 de 3 produtos com NCM em anexo da LC 214");
    expect(texto).toContain("Divergem: 1");
    expect(texto).toContain("Revisar: 1");
    expect(texto).toContain("Conferem: 1");
    expect(texto).toContain("Proposto: 200 / 200035");
    expect(texto).toContain("cClassTrib v1.71");
  });

  test("Aceita em lote, mantém os em revisão e gera o relatório", async () => {
    const pagina = await mountSuspended(ClassificarIbsCbs);
    await carregarPlanilha(pagina);

    const botao = (inicio: string) => pagina.findAll("button").find((b) => b.text().startsWith(inicio))!;
    expect(botao("Aceitar").text()).toBe("Aceitar 1 sem restrição");
    await botao("Aceitar").trigger("click");
    await botao("Manter sem redução").trigger("click");
    await flushPromises();
    expect(pagina.text()).not.toContain("sem decisão");

    // o cloro em revisão mostra a restrição e o fornecedor
    pagina.findAll(".v-chip").find((c) => c.text().startsWith("Revisar"))!.trigger("click");
    await flushPromises();
    expect(pagina.text()).toContain("confira: água, sanitária");
    expect(pagina.text()).toContain("Fornecedor: 000001");

    await botao("Gerar relatório").trigger("click");
    await flushPromises();
    const [abas, opcoes] = vi.mocked(writeXlsxFile).mock.calls[0] as any;
    expect(opcoes.sheets).toEqual(["Resumo", "Produtos", "Revisão", "Para o Siafw"]);
    expect(abas[3].map((l: any[]) => l.map((c) => c?.value ?? null))).toEqual([
      ["PRO_COD", "PRO_ST_IBS_CBS", "PRO_CLAS_IBS_CBS", "PRO_SAI_REF_IBSUF_RED", "PRO_SAI_REF_IBSMUN_RED", "PRO_SAI_REF_CBS_RED"],
      [11, "200", "200035", 60, 60, 60],
    ]);
  });
});
