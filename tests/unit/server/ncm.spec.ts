// @vitest-environment node

import { createApp, createRouter, toWebHandler } from "h3";
import { NotFoundError } from "~/infra/errors";
import ncm from "~/models/ncm";
import session from "~/models/session";
import authMiddleware from "~/server/middleware/auth";
import validarHandler from "~/server/api/v1/ncm/validar.post";
import codigoHandler from "~/server/api/v1/ncm/[codigo].get";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));
vi.mock("~/models/session", () => ({
  default: {
    findOneValidAndRenew: vi.fn(),
    EXPIRATION_IN_MILLISECONDS: 12 * 60 * 60 * 1000,
  },
}));
vi.mock("~/models/ncm", () => ({ default: { carregar: vi.fn() } }));

const sessionMock = vi.mocked(session);
const ncmMock = vi.mocked(ncm);

const app = createApp();
app.use(authMiddleware);
app.use(
  createRouter()
    .post("/api/v1/ncm/validar", validarHandler)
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
