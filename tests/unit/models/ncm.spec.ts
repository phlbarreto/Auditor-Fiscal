// @vitest-environment node

import { query } from "~/infra/database";
import { NotFoundError } from "~/infra/errors";
import ncm from "~/models/ncm";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));

const queryMock = vi.mocked(query);
const resultado = (rows: any[]) =>
  ({ rows, rowCount: rows.length }) as Awaited<ReturnType<typeof query>>;
const versao = (id: string) =>
  resultado([{ id, vigencia: "Vigente em 10/11/2026", ato: "Res 926", importada_em: new Date() }]);

beforeEach(() => {
  queryMock.mockReset();
  ncm.limparCache();
});

describe("ncm.carregar()", () => {
  test("Devolve a versão ativa e os códigos vigentes de 8 dígitos", async () => {
    queryMock
      .mockResolvedValueOnce(versao("v1"))
      .mockResolvedValueOnce(resultado([{ codigo: "84137080", caminho: "Bombas" }]));

    const { versao: v, tabela } = await ncm.carregar();

    expect(v).toMatchObject({ id: "v1", vigencia: "Vigente em 10/11/2026", ato: "Res 926" });
    expect(tabela.get("84137080")).toBe("Bombas");
    const sql = queryMock.mock.calls[1][0];
    expect(sql).toContain("nivel = 8");
    expect(sql).toContain("CURRENT_DATE");
  });

  test("Reaproveita a tabela em memória enquanto a versão ativa não muda", async () => {
    queryMock
      .mockResolvedValueOnce(versao("v1"))
      .mockResolvedValueOnce(resultado([{ codigo: "1", caminho: "a" }]))
      .mockResolvedValueOnce(versao("v1"));

    await ncm.carregar();
    await ncm.carregar();

    expect(queryMock).toHaveBeenCalledTimes(3);
  });

  test("Recarrega quando outra versão é ativada", async () => {
    queryMock
      .mockResolvedValueOnce(versao("v1"))
      .mockResolvedValueOnce(resultado([{ codigo: "1", caminho: "a" }]))
      .mockResolvedValueOnce(versao("v2"))
      .mockResolvedValueOnce(resultado([{ codigo: "2", caminho: "b" }]));

    await ncm.carregar();
    const { tabela } = await ncm.carregar();

    expect(tabela.has("2")).toBe(true);
    expect(tabela.has("1")).toBe(false);
  });

  test("Sem tabela importada lança NotFoundError orientando a importar", async () => {
    queryMock.mockResolvedValueOnce(resultado([]));
    const erro = await ncm.carregar().catch((e) => e);
    expect(erro).toBeInstanceOf(NotFoundError);
    expect(erro.action).toContain("ncm:importar");
  });
});
