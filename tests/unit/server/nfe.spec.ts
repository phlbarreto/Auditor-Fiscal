// @vitest-environment node

import { createApp, createRouter, toWebHandler } from "h3";
import nfe from "~/models/nfe";
import session from "~/models/session";
import authMiddleware from "~/server/middleware/auth";
import importarHandler from "~/server/api/v1/nfe/importar.post";
import resumoHandler from "~/server/api/v1/nfe/resumo.get";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));
vi.mock("~/models/session", () => ({
  default: {
    findOneValidAndRenew: vi.fn(),
    EXPIRATION_IN_MILLISECONDS: 12 * 60 * 60 * 1000,
  },
}));
vi.mock("~/models/nfe", () => ({ default: { salvar: vi.fn(), resumo: vi.fn() } }));

const sessionMock = vi.mocked(session);
const nfeMock = vi.mocked(nfe);

const app = createApp();
app.use(authMiddleware);
app.use(
  createRouter()
    .post("/api/v1/nfe/importar", importarHandler)
    .get("/api/v1/nfe/resumo", resumoHandler),
);
const handler = toWebHandler(app);

const chamar = (method: string, path: string, body?: unknown, cookie = "session_id=tok") =>
  handler(
    new Request(`http://localhost${path}`, {
      method,
      headers: { "content-type": "application/json", cookie },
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

const item = {
  nItem: 1,
  codigo: "0017",
  gtin: "7890000000001",
  gtinTrib: null,
  descricao: "  PRODUTO  ",
  ncm: "02011000",
  cest: null,
  extipi: null,
  cfop: "6102",
  unidade: "UN",
  origem: "0",
  cstIcms: "00",
};
const nota = {
  chave: "3".repeat(44),
  serie: 3,
  numero: 1,
  emissao: "2026-06-25T14:57:00-03:00",
  tipo: 1,
  emitente: { documento: "11222333000181", nome: "FORNECEDOR", uf: "MG" },
  destinatario: { documento: "44555666000199", nome: "CLIENTE", uf: "BA" },
  itens: [item],
};

beforeEach(() => {
  vi.clearAllMocks();
  nfeMock.salvar.mockResolvedValue({ novas: 1, existentes: 0, itens: 1 });
});

describe("POST /api/v1/nfe/importar", () => {
  test("Sem sessão responde 401", async () => {
    const res = await chamar("POST", "/api/v1/nfe/importar", { notas: [nota] }, "");
    expect(res.status).toBe(401);
  });

  test("Sem a permissão fiscal responde 403", async () => {
    logadoCom(["adm_site"]);
    const res = await chamar("POST", "/api/v1/nfe/importar", { notas: [nota] });
    expect(res.status).toBe(403);
    expect(nfeMock.salvar).not.toHaveBeenCalled();
  });

  test("Salva com o usuário da sessão e devolve o resultado", async () => {
    logadoCom(["fiscal"]);
    const res = await chamar("POST", "/api/v1/nfe/importar", { notas: [nota] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ novas: 1, existentes: 0, itens: 1 });
    const [notas, usuario] = nfeMock.salvar.mock.calls[0];
    expect(usuario).toBe("u1");
    // texto aparado e NCM preservado como texto
    expect(notas[0].itens[0]).toMatchObject({ descricao: "PRODUTO", ncm: "02011000" });
  });

  test("Campos livres longos são cortados no tamanho da coluna", async () => {
    logadoCom(["fiscal"]);
    const longa = { ...nota, itens: [{ ...item, unidade: "UNIDADE-X" }] };
    await chamar("POST", "/api/v1/nfe/importar", { notas: [longa] });
    expect(nfeMock.salvar.mock.calls[0][0][0].itens[0].unidade).toBe("UNIDAD");
  });

  test.each([
    ["sem notas", { notas: [] }],
    ["chave curta", { notas: [{ ...nota, chave: "123" }] }],
    ["NCM como número", { notas: [{ ...nota, itens: [{ ...item, ncm: 2011000 }] }] }],
    ["CFOP inválido", { notas: [{ ...nota, itens: [{ ...item, cfop: "61" }] }] }],
    ["nota sem itens", { notas: [{ ...nota, itens: [] }] }],
    ["data inválida", { notas: [{ ...nota, emissao: "25/06/2026" }] }],
    ["mais de 100 notas", { notas: Array.from({ length: 101 }, () => nota) }],
  ])("Corpo inválido (%s) responde 400", async (_, body) => {
    logadoCom(["fiscal"]);
    const res = await chamar("POST", "/api/v1/nfe/importar", body);
    expect(res.status).toBe(400);
    expect(nfeMock.salvar).not.toHaveBeenCalled();
  });

  test("Falha no banco responde 500 genérico", async () => {
    logadoCom(["fiscal"]);
    nfeMock.salvar.mockRejectedValue(new Error("conexão caiu"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await chamar("POST", "/api/v1/nfe/importar", { notas: [nota] });
    expect(res.status).toBe(500);
  });
});

describe("GET /api/v1/nfe/resumo", () => {
  test("Devolve os totais da base", async () => {
    logadoCom(["fiscal"]);
    nfeMock.resumo.mockResolvedValue({
      notas: 1,
      itens: 2,
      fornecedores: 1,
      clientes: 1,
      ncms: 2,
      primeiraEmissao: null,
      ultimaEmissao: null,
    });
    const res = await chamar("GET", "/api/v1/nfe/resumo");
    expect(res.status).toBe(200);
    expect((await res.json()).notas).toBe(1);
  });

  test("Sem a permissão fiscal responde 403", async () => {
    logadoCom([]);
    expect((await chamar("GET", "/api/v1/nfe/resumo")).status).toBe(403);
  });
});
