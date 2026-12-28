import { mountSuspended, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import readXlsxFile from "read-excel-file";
import writeXlsxFile from "write-excel-file";
import CorrigirIcms from "~/pages/corrigir-icms.vue";

vi.mock("read-excel-file", () => ({ default: vi.fn() }));
vi.mock("write-excel-file", () => ({ default: vi.fn() }));

const item = (n: string, ncms: string[], descricao: string, restricao: string[] = []) => ({
  item: n,
  segmento: "MATERIAIS DE CONSTRUÇÃO",
  cest: "10.006.00",
  ncmTexto: ncms.join(" e "),
  ncms,
  descricao,
  restricao,
  acordos: null,
  mvaAjustada: null,
  mvaOriginal: null,
});

registerEndpoint("/api/v1/st/anexo", () => ({
  versao: {
    uf: "BA",
    vigencia: "REDAÇÃO VIGENTE ANO 2026",
    ato: "Decreto 24.540/26",
    foraDaComparacao: ["Item 1.1"],
  },
  itens: [
    item("8.6", ["3917"], "Tubos de plásticos, para uso na construção", ["construção"]),
    item("8.79", ["8481"], "Torneiras, válvulas e dispositivos semelhantes"),
  ],
}));
registerEndpoint("/api/v1/ncm/validar", {
  method: "POST",
  handler: () => ({
    versao: { vigencia: "Vigente", ato: "Res" },
    resultados: [
      { situacao: "valido", ncm: "84819090", caminho: "Torneiras > Outros" },
      { situacao: "valido", ncm: "39173900", caminho: "Tubos > Outros" },
      { situacao: "valido", ncm: "25051000", caminho: "Areias naturais" },
    ],
  }),
});

const PLANILHA = [
  ["PRO_COD", "PRO_NOME", "PRO_CF", "PRO_CSO", "CFOP_CODSN"],
  [324, "DESVIADOR - JACUZZI", "84819090", 102, null],
  [10, "MANGUEIRA SILICONE FLEX", "39173900", 102, null],
  [33, "AREIA ENSACADA P/ FILTRO", "25051000", 102, "5.102"],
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

describe("Correção do ICMS (/corrigir-icms)", () => {
  test("Compara com o Anexo 1 e separa as divergências com restrição", async () => {
    const pagina = await mountSuspended(CorrigirIcms);
    await carregarPlanilha(pagina);

    const texto = pagina.text();
    expect(texto).toContain("2 de 3 produtos com NCM no Anexo 1");
    expect(texto).toContain("Divergem: 2");
    expect(texto).toContain("Com restrição: 1");
    expect(texto).toContain("Conferem: 1");
    expect(texto).toContain("MANGUEIRA SILICONE FLEX");
    expect(texto).toContain("confira: construção");
    expect(texto).toContain("NCM no Anexo 1, tributação sem ST");
    expect(texto).toContain("Anexo: REDAÇÃO VIGENTE ANO 2026");
    expect(texto).toContain("Fora da comparação (o anexo remete a outro anexo, sem NCM): Item 1.1");
  });

  test("Aceita em lote só as sem restrição e gera o relatório", async () => {
    const pagina = await mountSuspended(CorrigirIcms);
    await carregarPlanilha(pagina);

    const lote = pagina.findAll("button").find((b) => b.text().includes("sem restrição"))!;
    expect(lote.text()).toBe("Aceitar 1 sem restrição");
    await lote.trigger("click");
    await flushPromises();
    expect(pagina.text()).toContain("1 divergência(s) sem decisão");

    const gerar = pagina.findAll("button").find((b) => b.text() === "Gerar relatório")!;
    await gerar.trigger("click");
    await flushPromises();

    const [abas, opcoes] = vi.mocked(writeXlsxFile).mock.calls[0] as any;
    expect(opcoes.sheets).toEqual(["Resumo", "Produtos", "Divergências", "Para o Siafw"]);
    const siafw = abas[3].map((l: any[]) => l.map((c) => c?.value ?? null));
    expect(siafw).toEqual([
      ["PRO_COD", "PRO_CSO", "CFOP_CODSN"],
      [324, "500", null],
    ]);
  });
});
