// @vitest-environment node

import { createApp, createRouter, toWebHandler } from "h3";
import { NotFoundError, UnauthorizedError } from "~/infra/errors";
import authentication from "~/models/authentication";
import session from "~/models/session";
import user from "~/models/user";
import authMiddleware from "~/server/middleware/auth";
import loginHandler from "~/server/api/v1/login.post";
import logoutHandler from "~/server/api/v1/logout.delete";
import userHandler from "~/server/api/v1/user.get";
import usersHandler from "~/server/api/v1/users.post";
import { exigeSessao } from "~/server/utils/auth";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));
vi.mock("~/models/session", () => ({
  default: {
    create: vi.fn(),
    findOneValidAndRenew: vi.fn(),
    expireByToken: vi.fn(),
    EXPIRATION_IN_MILLISECONDS: 12 * 60 * 60 * 1000,
  },
}));
vi.mock("~/models/user", () => ({
  default: { create: vi.fn(), findOneById: vi.fn(), findOneByEmail: vi.fn() },
}));
vi.mock("~/models/authentication", () => ({
  default: { getAuthenticatedUser: vi.fn() },
}));
vi.mock("~/models/password", () => ({
  hashPass: vi.fn(async () => "hash"),
}));

const sessionMock = vi.mocked(session);
const userMock = vi.mocked(user);
const authMock = vi.mocked(authentication);

const app = createApp();
app.use(authMiddleware);
app.use(
  createRouter()
    .post("/api/v1/login", loginHandler)
    .delete("/api/v1/logout", logoutHandler)
    .get("/api/v1/user", userHandler)
    .post("/api/v1/users", usersHandler),
);
const handler = toWebHandler(app);

const chamar = (
  method: string,
  path: string,
  { body, cookie }: { body?: unknown; cookie?: string } = {},
) =>
  handler(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(cookie ? { cookie: `session_id=${cookie}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

const sessaoValida = (features: string[] = [], renovada = false) =>
  sessionMock.findOneValidAndRenew.mockResolvedValue({
    id: "s1",
    user_id: "u1",
    features,
    expires_at: new Date(),
    renovada,
  });

beforeEach(() => {
  vi.clearAllMocks();
  sessionMock.findOneValidAndRenew.mockReset();
});

describe("exigeSessao()", () => {
  test.each([
    ["GET", "/api/v1/user", true],
    ["POST", "/api/v1/users", true],
    ["GET", "/api/v1/qualquer-rota-nova", true],
    ["GET", "/api/outra-versao", true],
    ["POST", "/api/v1/login", false],
    ["DELETE", "/api/v1/logout", false],
    ["GET", "/api/v1/login", true],
    ["POST", "/API/V1/USERS", true],
    ["POST", "/api/v1/%75sers", true],
    ["GET", "/api/v1/%E0%A4%A", true],
    ["GET", "/login", false],
    ["GET", "/corrigir-icms", false],
  ])("%s %s → exige sessão: %s", (method, path, esperado) => {
    expect(exigeSessao(method, path)).toBe(esperado);
  });
});

describe("Middleware de autenticação", () => {
  test("Sem cookie responde 401", async () => {
    const res = await chamar("GET", "/api/v1/user");
    expect(res.status).toBe(401);
    expect(sessionMock.findOneValidAndRenew).not.toHaveBeenCalled();
  });

  test("Sessão inválida responde 401 e limpa o cookie", async () => {
    sessionMock.findOneValidAndRenew.mockRejectedValue(
      new UnauthorizedError({ message: "x", action: "y" }),
    );
    const res = await chamar("GET", "/api/v1/user", { cookie: "velho" });
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toMatch(/session_id=;.*Max-Age=0/);
  });

  test("Sessão renovada reenvia o cookie com validade de 12h", async () => {
    sessaoValida([], true);
    userMock.findOneById.mockResolvedValue({
      id: "u1",
      name: "Pedro",
      email: "p@ex.com",
      password: "hash",
      features: [],
    });
    const res = await chamar("GET", "/api/v1/user", { cookie: "tok" });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toContain("session_id=tok");
    expect(cookie).toContain("Max-Age=43200");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  test("Sessão não renovada (menos de 1 min) não reenvia o cookie", async () => {
    sessaoValida([], false);
    userMock.findOneById.mockResolvedValue({
      id: "u1", name: "P", email: "p@ex.com", password: "h", features: [],
    });
    const res = await chamar("GET", "/api/v1/user", { cookie: "tok" });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  test("Erro inesperado na validação da sessão responde 500", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    sessionMock.findOneValidAndRenew.mockRejectedValue(new Error("banco fora"));
    const res = await chamar("GET", "/api/v1/user", { cookie: "tok" });
    expect(res.status).toBe(500);
  });
});

describe("GET /api/v1/user", () => {
  test("Devolve o usuário da sessão sem a senha", async () => {
    sessaoValida(["adm_site"]);
    userMock.findOneById.mockResolvedValue({
      id: "u1",
      name: "Pedro",
      email: "p@ex.com",
      password: "hash",
      features: ["adm_site"],
    });
    const res = await chamar("GET", "/api/v1/user", { cookie: "tok" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: "u1",
      name: "Pedro",
      email: "p@ex.com",
      features: ["adm_site"],
    });
    expect(userMock.findOneById).toHaveBeenCalledWith("u1");
  });

  test("Usuário removido responde 404", async () => {
    sessaoValida();
    userMock.findOneById.mockRejectedValue(
      new NotFoundError({ message: "n", action: "a" }),
    );
    const res = await chamar("GET", "/api/v1/user", { cookie: "tok" });
    expect(res.status).toBe(404);
  });
});

describe("POST /api/v1/login", () => {
  const credenciais = { email: "p@ex.com", password: "segredo123" };

  test("Credenciais corretas criam sessão e definem o cookie", async () => {
    authMock.getAuthenticatedUser.mockResolvedValue({ id: "u1" } as any);
    sessionMock.create.mockResolvedValue({ token: "novo" });

    const res = await chamar("POST", "/api/v1/login", { body: credenciais });

    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("session_id=novo");
    expect(sessionMock.create).toHaveBeenCalledWith("u1");
    expect(sessionMock.expireByToken).not.toHaveBeenCalled();
  });

  test("Encerra a sessão anterior do navegador ao logar de novo", async () => {
    authMock.getAuthenticatedUser.mockResolvedValue({ id: "u1" } as any);
    sessionMock.create.mockResolvedValue({ token: "novo" });

    await chamar("POST", "/api/v1/login", { body: credenciais, cookie: "antigo" });

    expect(sessionMock.expireByToken).toHaveBeenCalledWith("antigo");
  });

  test("Credenciais erradas respondem 401 com mensagem genérica", async () => {
    authMock.getAuthenticatedUser.mockRejectedValue(
      new UnauthorizedError({ message: "Senha não confere.", action: "a" }),
    );
    const res = await chamar("POST", "/api/v1/login", { body: credenciais });
    expect(res.status).toBe(401);
    // O h3 puro não serializa `message` (o Nitro sim); confere o data e que a
    // mensagem que revela qual dado falhou não vazou
    const corpo = await res.text();
    expect(JSON.parse(corpo).data.action).toBe(
      "Verifique se o email e senha estão corretos",
    );
    expect(corpo).not.toContain("Senha não confere");
    expect(sessionMock.create).not.toHaveBeenCalled();
  });

  test.each([
    [{}],
    [{ email: "p@ex.com" }],
    [{ password: "x" }],
    [{ email: "", password: "" }],
  ])("Corpo inválido %j responde 400", async (body) => {
    const res = await chamar("POST", "/api/v1/login", { body });
    expect(res.status).toBe(400);
    expect(authMock.getAuthenticatedUser).not.toHaveBeenCalled();
  });

  test("Não exige sessão", async () => {
    authMock.getAuthenticatedUser.mockResolvedValue({ id: "u1" } as any);
    sessionMock.create.mockResolvedValue({ token: "novo" });
    await chamar("POST", "/api/v1/login", { body: credenciais });
    expect(sessionMock.findOneValidAndRenew).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/v1/logout", () => {
  test("Encerra a sessão e limpa o cookie", async () => {
    const res = await chamar("DELETE", "/api/v1/logout", { cookie: "tok" });
    expect(res.status).toBe(200);
    expect(sessionMock.expireByToken).toHaveBeenCalledWith("tok");
    expect(res.headers.get("set-cookie")).toMatch(/session_id=;.*Max-Age=0/);
  });

  test("Sem cookie também responde 200 (idempotente)", async () => {
    const res = await chamar("DELETE", "/api/v1/logout");
    expect(res.status).toBe(200);
    expect(sessionMock.expireByToken).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/users", () => {
  const novo = { name: "Fulano", email: "f@ex.com", password: "senhaforte" };

  test("Sem login responde 401", async () => {
    const res = await chamar("POST", "/api/v1/users", { body: novo });
    expect(res.status).toBe(401);
    expect(userMock.create).not.toHaveBeenCalled();
  });

  test("Logado sem adm_site responde 403", async () => {
    sessaoValida([]);
    const res = await chamar("POST", "/api/v1/users", { body: novo, cookie: "tok" });
    expect(res.status).toBe(403);
    expect(userMock.create).not.toHaveBeenCalled();
  });

  test("Com adm_site cria o usuário (201) com a senha em hash", async () => {
    sessaoValida(["adm_site"]);
    userMock.create.mockResolvedValue({ id: "u2", name: "Fulano", email: "f@ex.com" });

    const res = await chamar("POST", "/api/v1/users", { body: novo, cookie: "tok" });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "u2", name: "Fulano", email: "f@ex.com" });
    expect(userMock.create).toHaveBeenCalledWith({
      name: "Fulano",
      email: "f@ex.com",
      hashedPassword: "hash",
    });
  });

  test.each([
    [{ ...novo, email: "nao-e-email" }],
    [{ ...novo, password: "curta" }],
    [{ ...novo, name: "" }],
    [{ ...novo, name: "x".repeat(31) }],
    [{ email: "f@ex.com", password: "senhaforte" }],
  ])("Dados inválidos %j respondem 400", async (body) => {
    sessaoValida(["adm_site"]);
    const res = await chamar("POST", "/api/v1/users", { body, cookie: "tok" });
    expect(res.status).toBe(400);
    expect(userMock.create).not.toHaveBeenCalled();
  });
});
