// @vitest-environment node

import { createApp, createRouter, toWebHandler } from "h3";
import { NotFoundError } from "~/infra/errors";
import session from "~/models/session";
import st from "~/models/st";
import authMiddleware from "~/server/middleware/auth";
import anexoHandler from "~/server/api/v1/st/anexo.get";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));
vi.mock("~/models/session", () => ({
  default: {
    findOneValidAndRenew: vi.fn(),
    EXPIRATION_IN_MILLISECONDS: 12 * 60 * 60 * 1000,
  },
}));
vi.mock("~/models/st", () => ({ default: { carregar: vi.fn() } }));

const sessionMock = vi.mocked(session);
const stMock = vi.mocked(st);

const app = createApp();
app.use(authMiddleware);
app.use(createRouter().get("/api/v1/st/anexo", anexoHandler));
const handler = toWebHandler(app);

const chamar = () =>
  handler(
    new Request("http://localhost/api/v1/st/anexo", { headers: { cookie: "session_id=tok" } }),
  );

const logadoCom = (features: string[]) =>
  sessionMock.findOneValidAndRenew.mockResolvedValue({
    id: "s1",
    user_id: "u1",
    features,
    expires_at: new Date(),
    renovada: false,
  });

beforeEach(() => vi.clearAllMocks());

describe("GET /api/v1/st/anexo", () => {
  test("Sem a permissão fiscal responde 403", async () => {
    logadoCom([]);
    expect((await chamar()).status).toBe(403);
    expect(stMock.carregar).not.toHaveBeenCalled();
  });

  test("Devolve a versão ativa (sem id) e os itens", async () => {
    logadoCom(["fiscal"]);
    const item = { item: "8.6", ncms: ["3917"], restricao: ["construção"] };
    stMock.carregar.mockResolvedValue({
      versao: {
        id: "v1",
        uf: "BA",
        vigencia: "REDAÇÃO VIGENTE ANO 2026",
        ato: "Decreto 24.540/26",
        foraDaComparacao: ["Item 1.1"],
        importadaEm: new Date(),
      },
      itens: [item as any],
    });
    const res = await chamar();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      versao: {
        uf: "BA",
        vigencia: "REDAÇÃO VIGENTE ANO 2026",
        ato: "Decreto 24.540/26",
        foraDaComparacao: ["Item 1.1"],
      },
      itens: [item],
    });
    expect(stMock.carregar).toHaveBeenCalledWith("BA");
  });

  test("Sem anexo importado responde 404 com a orientação", async () => {
    logadoCom(["fiscal"]);
    stMock.carregar.mockRejectedValue(
      new NotFoundError({ message: "sem anexo", action: "npm run st:importar" }),
    );
    const res = await chamar();
    expect(res.status).toBe(404);
    expect((await res.json()).data.action).toContain("st:importar");
  });
});
