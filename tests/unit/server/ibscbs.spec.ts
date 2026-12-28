// @vitest-environment node

import { createApp, createRouter, toWebHandler } from "h3";
import { NotFoundError } from "~/infra/errors";
import ibscbs from "~/models/ibscbs";
import session from "~/models/session";
import authMiddleware from "~/server/middleware/auth";
import tabelasHandler from "~/server/api/v1/ibs-cbs/tabelas.get";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));
vi.mock("~/models/session", () => ({
  default: {
    findOneValidAndRenew: vi.fn(),
    EXPIRATION_IN_MILLISECONDS: 12 * 60 * 60 * 1000,
  },
}));
vi.mock("~/models/ibscbs", () => ({ default: { carregar: vi.fn() } }));

const sessionMock = vi.mocked(session);
const ibscbsMock = vi.mocked(ibscbs);

const app = createApp();
app.use(authMiddleware);
app.use(createRouter().get("/api/v1/ibs-cbs/tabelas", tabelasHandler));
const handler = toWebHandler(app);
const chamar = () =>
  handler(new Request("http://localhost/api/v1/ibs-cbs/tabelas", { headers: { cookie: "session_id=tok" } }));

const logadoCom = (features: string[]) =>
  sessionMock.findOneValidAndRenew.mockResolvedValue({
    id: "s1",
    user_id: "u1",
    features,
    expires_at: new Date(),
    renovada: false,
  });

beforeEach(() => vi.clearAllMocks());

describe("GET /api/v1/ibs-cbs/tabelas", () => {
  test("Sem a permissão fiscal responde 403", async () => {
    logadoCom([]);
    expect((await chamar()).status).toBe(403);
    expect(ibscbsMock.carregar).not.toHaveBeenCalled();
  });

  test("Devolve versões, tabela cClassTrib e itens da LC 214", async () => {
    logadoCom(["fiscal"]);
    const dados = {
      versoes: {
        cclasstrib: { versao: "1.71", publicacao: "2026-09-01" },
        lc214: { arquivo: "lcp214.htm", importadaEm: "2026-11-12T13:00:00.000Z" },
      },
      tabela: [{ codigo: "000001" }],
      itens: [{ anexo: 8, item: "5" }],
    };
    ibscbsMock.carregar.mockResolvedValue(dados as any);
    const res = await chamar();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(dados);
  });

  test("Sem as tabelas importadas responde 404 com a orientação", async () => {
    logadoCom(["fiscal"]);
    ibscbsMock.carregar.mockRejectedValue(
      new NotFoundError({ message: "sem tabela", action: "npm run cclasstrib:importar" }),
    );
    const res = await chamar();
    expect(res.status).toBe(404);
    expect((await res.json()).data.action).toContain("cclasstrib:importar");
  });
});
