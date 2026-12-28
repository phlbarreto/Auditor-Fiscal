// @vitest-environment node

import { query } from "~/infra/database";
import { NotFoundError } from "~/infra/errors";
import ibscbs from "~/models/ibscbs";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));

const queryMock = vi.mocked(query);
const resultado = (rows: any[]) =>
  ({ rows, rowCount: rows.length }) as Awaited<ReturnType<typeof query>>;

const versoes = (cclasstrib: string | null, lc214: string | null) =>
  resultado([
    {
      cclasstrib_id: cclasstrib,
      versao: "1.71",
      publicacao: "2026-09-01",
      lc214_id: lc214,
      arquivo: "lcp214.htm",
      importada_em: new Date("2026-11-12T13:00:00Z"),
    },
  ]);

beforeEach(() => {
  queryMock.mockReset();
  ibscbs.limparCache();
});

describe("ibscbs.carregar()", () => {
  test("Versões ativas, tabela e itens; em memória enquanto as versões não mudam", async () => {
    queryMock
      .mockResolvedValueOnce(versoes("c1", "l1"))
      .mockResolvedValueOnce(
        resultado([
          { codigo: "200035", cst: "200", nome: "Higiene", p_red_ibs: "60.00", p_red_cbs: "60.00", anexo: 8, nfe: true, nfce: true },
        ]),
      )
      .mockResolvedValueOnce(
        resultado([
          {
            anexo: 8, item: "5", titulo_anexo: "HIGIENE", grupo: null, descricao: "Água sanitária",
            ncms: ["38089419"], excecoes: [], finalidade: null, restricao: ["água", "sanitária"],
          },
        ]),
      )
      .mockResolvedValueOnce(versoes("c1", "l1"));

    const r = await ibscbs.carregar();
    expect(r.versoes).toEqual({
      cclasstrib: { versao: "1.71", publicacao: "2026-09-01" },
      lc214: { arquivo: "lcp214.htm", importadaEm: "2026-11-12T13:00:00.000Z" },
    });
    expect(r.tabela).toEqual([
      { codigo: "200035", cst: "200", nome: "Higiene", pRedIbs: 60, pRedCbs: 60, anexo: 8, nfe: true, nfce: true },
    ]);
    expect(r.itens[0]).toMatchObject({ tituloAnexo: "HIGIENE", restricao: ["água", "sanitária"] });

    await ibscbs.carregar();
    expect(queryMock).toHaveBeenCalledTimes(4);
  });

  test("Sem a tabela cClassTrib ou sem a LC 214: NotFoundError com a orientação", async () => {
    queryMock.mockResolvedValueOnce(versoes(null, "l1"));
    const semTabela = await ibscbs.carregar().catch((e) => e);
    expect(semTabela).toBeInstanceOf(NotFoundError);
    expect(semTabela.action).toContain("cclasstrib:importar");

    queryMock.mockResolvedValueOnce(versoes("c1", null));
    expect((await ibscbs.carregar().catch((e) => e)).action).toContain("lc214:importar");
  });
});
