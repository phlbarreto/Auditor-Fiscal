// @vitest-environment node

import { query } from "~/infra/database";
import { NotFoundError } from "~/infra/errors";
import st from "~/models/st";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));

const queryMock = vi.mocked(query);
const resultado = (rows: any[]) =>
  ({ rows, rowCount: rows.length }) as Awaited<ReturnType<typeof query>>;

const versao = (id: string) => ({
  id,
  uf: "BA",
  vigencia: "REDAÇÃO VIGENTE ANO 2026",
  ato: "Modificações: Decreto 24.540/26",
  fora_da_comparacao: ["Item 1.1"],
  importada_em: new Date("2026-11-12T12:00:00Z"),
});
const linhaItem = {
  item: "8.6",
  segmento: "MATERIAIS DE CONSTRUÇÃO E CONGÊNERES",
  cest: "10.006.00",
  ncm_texto: "3917",
  ncms: ["3917"],
  descricao: "Tubos de plásticos, para uso na construção",
  restricao: ["construção"],
  acordos: "Prot. ICMS 104/09",
  mva_ajustada: null,
  mva_original: "35%",
};

beforeEach(() => {
  queryMock.mockReset();
  st.limparCache();
});

describe("st.carregar()", () => {
  test("Versão ativa da UF e os itens com NCM, em memória por versão", async () => {
    queryMock
      .mockResolvedValueOnce(resultado([versao("v1")]))
      .mockResolvedValueOnce(resultado([linhaItem]))
      .mockResolvedValueOnce(resultado([versao("v1")]));

    const r = await st.carregar("BA");
    expect(r.versao).toMatchObject({ id: "v1", uf: "BA", foraDaComparacao: ["Item 1.1"] });
    expect(r.itens).toEqual([
      {
        item: "8.6",
        segmento: "MATERIAIS DE CONSTRUÇÃO E CONGÊNERES",
        cest: "10.006.00",
        ncmTexto: "3917",
        ncms: ["3917"],
        descricao: "Tubos de plásticos, para uso na construção",
        restricao: ["construção"],
        acordos: "Prot. ICMS 104/09",
        mvaAjustada: null,
        mvaOriginal: "35%",
      },
    ]);
    expect(queryMock.mock.calls[0][1]).toEqual(["BA"]);
    expect(queryMock.mock.calls[1][0]).toContain("NOT revogado AND cardinality(ncms) > 0");

    // mesma versão: não busca os itens de novo
    await st.carregar("BA");
    expect(queryMock).toHaveBeenCalledTimes(3);
  });

  test("Sem anexo importado: NotFoundError com a orientação", async () => {
    queryMock.mockResolvedValueOnce(resultado([]));
    const erro = await st.carregar("BA").catch((e) => e);
    expect(erro).toBeInstanceOf(NotFoundError);
    expect(erro.action).toContain("npm run st:importar");
  });
});
