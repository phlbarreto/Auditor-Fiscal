// @vitest-environment node

import { query } from "~/infra/database";
import { UnauthorizedError } from "~/infra/errors";
import session from "~/models/session";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));

const queryMock = vi.mocked(query);
const resultado = (rows: any[]) =>
  ({ rows, rowCount: rows.length }) as Awaited<ReturnType<typeof query>>;

beforeEach(() => {
  queryMock.mockReset();
});

describe("session.EXPIRATION_IN_MILLISECONDS", () => {
  test("Sessão expira em 12 horas", () => {
    expect(session.EXPIRATION_IN_MILLISECONDS).toBe(12 * 60 * 60 * 1000);
  });
});

describe("session.create()", () => {
  test("Cria sessão com token de 96 caracteres hex e expiração de 12h", async () => {
    queryMock.mockResolvedValueOnce(resultado([{ id: "s1" }]));
    const antes = Date.now();

    await session.create("user-1");

    const [, params] = queryMock.mock.calls[0];
    const [token, userId, expiresAt] = params as [string, string, Date];
    expect(token).toMatch(/^[0-9a-f]{96}$/);
    expect(userId).toBe("user-1");
    const diferenca = expiresAt.getTime() - antes;
    expect(diferenca).toBeGreaterThanOrEqual(session.EXPIRATION_IN_MILLISECONDS - 1000);
    expect(diferenca).toBeLessThanOrEqual(session.EXPIRATION_IN_MILLISECONDS + 1000);
  });

  test("Gera tokens diferentes a cada sessão", async () => {
    queryMock.mockResolvedValue(resultado([{}]));
    await session.create("u");
    await session.create("u");
    const tokens = queryMock.mock.calls.map(([, params]) => (params as string[])[0]);
    expect(tokens[0]).not.toBe(tokens[1]);
  });
});

describe("session.findOneValidAndRenew()", () => {
  test("Devolve a sessão com as permissões do usuário", async () => {
    const linha = {
      id: "s1",
      user_id: "u1",
      features: ["adm_site"],
      expires_at: new Date(),
      renovada: true,
    };
    queryMock.mockResolvedValueOnce(resultado([linha]));

    await expect(session.findOneValidAndRenew("tok")).resolves.toEqual(linha);
    expect(queryMock.mock.calls[0][1]).toEqual(["tok"]);
  });

  test("Renova por 12h com no máximo uma escrita por minuto", async () => {
    queryMock.mockResolvedValueOnce(resultado([{ id: "s1" }]));
    await session.findOneValidAndRenew("tok");
    const sql = queryMock.mock.calls[0][0];
    expect(sql).toContain("interval '12 hours'");
    expect(sql).toContain("interval '1 minute'");
    expect(sql).toContain("expires_at > NOW()");
  });

  test("Lança UnauthorizedError quando não há sessão válida", async () => {
    queryMock.mockResolvedValueOnce(resultado([]));
    await expect(session.findOneValidAndRenew("tok")).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });
});

describe("session.expireByToken()", () => {
  test("Expira a sessão do token informado", async () => {
    queryMock.mockResolvedValueOnce(resultado([]));
    await session.expireByToken("tok");
    expect(queryMock.mock.calls[0][1]).toEqual(["tok"]);
  });

  test("Não lança erro quando o token não existe (logout idempotente)", async () => {
    queryMock.mockResolvedValueOnce(resultado([]));
    await expect(session.expireByToken("inexistente")).resolves.toBeUndefined();
  });
});
