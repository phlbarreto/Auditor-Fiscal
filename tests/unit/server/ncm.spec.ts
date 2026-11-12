// @vitest-environment node

import { createApp, createRouter, toWebHandler } from "h3";
import { NotFoundError } from "~/infra/errors";
import ncm from "~/models/ncm";
import session from "~/models/session";
import authMiddleware from "~/server/middleware/auth";
import validarHandler from "~/server/api/v1/ncm/validar.post";
import codigoHandler from "~/server/api/v1/ncm/[codigo].get";
import referenciasHandler from "~/server/api/v1/ncm/referencias.post";
import nfe from "~/models/nfe";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));
vi.mock("~/models/nfe", () => ({ default: { itensAgrupados: vi.fn() } }));
vi.mock("~/models/session", () => ({
  default: {
    findOneValidAndRenew: vi.fn(),
    EXPIRATION_IN_MILLISECONDS: 12 * 60 * 60 * 1000,
  },
}));
vi.mock("~/models/ncm", () => ({ default: { carregar: vi.fn() } }));

const sessionMock = vi.mocked(session);
const ncmMock = vi.mocked(ncm);
const nfeMock = vi.mocked(nfe);

const app = createApp();
app.use(authMiddleware);
app.use(
  createRouter()
    .post("/api/v1/ncm/validar", validarHandler)
    .post("/api/v1/ncm/referencias", referenciasHandler)
    .get("/api/v1/ncm/:codigo", codigoHandler),
);
const handler = toWebHandler(app);

const chamar = (method: string, path: string, body?: unknown) =>
  handler(
    new Request(`http://localhost${path}`, {
      method,
      headers: { "content-type": "application/json", cookie: "session_id=tok" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

const logadoCom = (features: string[]) =>
  sessionMock.findOneValidAndRenew.mockResolvedValue({
    id: "s1",
    user_id: "u1",
    features,
    expires_at: new Date(),
    renovada: false,
  });

beforeEach(() => {
  vi.clearAllMocks();
  ncmMock.carregar.mockResolvedValue({
    versao: { id: "v1", vigencia: "Vigente em 10/11/2026", ato: "Res 926", importadaEm: new Date() },
    tabela: new Map([
      ["28363000", "Carbonatos > Bicarbonato de sódio"],
      ["84137080", "Bombas > Outras"],
    ]),
  });
});

describe("POST /api/v1/ncm/validar", () => {
  test("Sem a permissão fiscal responde 403", async () => {
    logadoCom([]);
    const res = await chamar("POST", "/api/v1/ncm/validar", { produtos: [{ ncm: "1" }] });
    expect(res.status).toBe(403);
    expect(ncmMock.carregar).not.toHaveBeenCalled();
  });

  test("Classifica na ordem enviada e informa a versão da tabela", async () => {
    logadoCom(["fiscal"]);
    const res = await chamar("POST", "/api/v1/ncm/validar", {
      produtos: [{ ncm: 84137080 }, { ncm: "283630000" }, { ncm: null }],
    });
    expect(res.status).toBe(200);
    const corpo = await res.json();
    expect(corpo.versao).toEqual({ vigencia: "Vigente em 10/11/2026", ato: "Res 926" });
    expect(corpo.resultados.map((r: any) => [r.situacao, r.ncm])).toEqual([
      ["valido", "84137080"],
      ["corrigido_auto", "28363000"],
      ["invalido", null],
    ]);
  });

  test.each([
    [{}],
    [{ produtos: [] }],
    [{ produtos: [{ ncm: { x: 1 } }] }],
    [{ produtos: Array.from({ length: 5001 }, () => ({ ncm: "1" })) }],
  ])("Corpo inválido responde 400", async (body) => {
    logadoCom(["fiscal"]);
    const res = await chamar("POST", "/api/v1/ncm/validar", body);
    expect(res.status).toBe(400);
  });

  test("Sem tabela importada responde 404 com a orientação", async () => {
    logadoCom(["fiscal"]);
    ncmMock.carregar.mockRejectedValue(
      new NotFoundError({ message: "sem tabela", action: "npm run ncm:importar" }),
    );
    const res = await chamar("POST", "/api/v1/ncm/validar", { produtos: [{ ncm: "1" }] });
    expect(res.status).toBe(404);
    expect((await res.json()).data.action).toContain("ncm:importar");
  });
});

describe("GET /api/v1/ncm/:codigo", () => {
  test("NCM vigente devolve o caminho", async () => {
    logadoCom(["fiscal"]);
    const res = await chamar("GET", "/api/v1/ncm/84137080");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ codigo: "84137080", caminho: "Bombas > Outras" });
  });

  test("NCM inexistente responde 404", async () => {
    logadoCom(["fiscal"]);
    const res = await chamar("GET", "/api/v1/ncm/12345678");
    expect(res.status).toBe(404);
  });

  test("Código sem 8 dígitos responde 400", async () => {
    logadoCom(["fiscal"]);
    expect((await chamar("GET", "/api/v1/ncm/8413")).status).toBe(400);
  });

  test("Sem a permissão fiscal responde 403", async () => {
    logadoCom(["adm_site"]);
    expect((await chamar("GET", "/api/v1/ncm/84137080")).status).toBe(403);
  });
});

describe("POST /api/v1/ncm/referencias", () => {
  const itemFornecedor = (descricao: string, ncm: string) => ({
    fornecedorDocumento: "11222333000181",
    fornecedorNome: "BOMBAX INDUSTRIA LTDA",
    codigo: "B-1000",
    descricao,
    ncm,
    notas: 2,
    ultimaNota: 150,
    ultimaEmissao: "2026-06-25T17:57:00.000Z",
  });

  test("Sem a permissão fiscal responde 403", async () => {
    logadoCom([]);
    const res = await chamar("POST", "/api/v1/ncm/referencias", { produtos: [{ nome: "X" }] });
    expect(res.status).toBe(403);
    expect(nfeMock.itensAgrupados).not.toHaveBeenCalled();
  });

  test("Devolve a referência na ordem enviada, com a descrição oficial do NCM do fornecedor", async () => {
    logadoCom(["fiscal"]);
    nfeMock.itensAgrupados.mockResolvedValue([
      itemFornecedor("BOMBA CENTRIFUGA BOMBAX 1CV", "84137080"),
      itemFornecedor("BICARBONATO DE SODIO BOMBAX 25KG", "28363000"),
      itemFornecedor("FILTRO AREIA BOMBAX", "99999999"),
    ]);
    const res = await chamar("POST", "/api/v1/ncm/referencias", {
      produtos: [
        { nome: "ESCADA INOX" },
        { nome: "BOMBA CENTRIFUGA 1 CV - BOMBAX", ref: null },
        { nome: "FILTRO AREIA - BOMBAX" },
        { nome: "BICARBONATO SODIO - BOMBAX", ref: 123 },
      ],
    });
    expect(res.status).toBe(200);
    const corpo = await res.json();
    expect(corpo.base).toEqual({ produtos: 3, fornecedores: 1 });
    expect(corpo.referencias[0]).toBeNull();
    expect(corpo.referencias[1]).toMatchObject({
      ncm: "84137080",
      confianca: "alta",
      caminho: "Bombas > Outras",
      vigente: true,
    });
    // NCM do fornecedor fora da tabela vigente
    expect(corpo.referencias[2]).toMatchObject({ ncm: "99999999", caminho: null, vigente: false });
    expect(corpo.referencias[3]).toMatchObject({ ncm: "28363000", vigente: true });
  });

  test("Sem notas importadas: todas sem referência", async () => {
    logadoCom(["fiscal"]);
    nfeMock.itensAgrupados.mockResolvedValue([]);
    const res = await chamar("POST", "/api/v1/ncm/referencias", { produtos: [{ nome: "A" }, { nome: "B" }] });
    expect(await res.json()).toEqual({ base: { produtos: 0, fornecedores: 0 }, referencias: [null, null] });
  });

  test.each([[{}], [{ produtos: [] }], [{ produtos: [{ nome: "x".repeat(301) }] }]])(
    "Corpo inválido responde 400",
    async (body) => {
      logadoCom(["fiscal"]);
      expect((await chamar("POST", "/api/v1/ncm/referencias", body)).status).toBe(400);
    },
  );
});
