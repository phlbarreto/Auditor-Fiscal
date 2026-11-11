// @vitest-environment node

import { query } from "~/infra/database";
import { NotFoundError, ValidationError } from "~/infra/errors";
import user from "~/models/user";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));

const queryMock = vi.mocked(query);

beforeEach(() => {
  queryMock.mockReset();
});

describe("user.create()", () => {
  const novo = { name: "Pedro", email: "p@ex.com", hashedPassword: "hash" };

  test("Insere e devolve id, nome e email (sem a senha)", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ id: "u1", name: "Pedro", email: "p@ex.com" }],
      rowCount: 1,
    } as any);

    await expect(user.create(novo)).resolves.toEqual({
      id: "u1",
      name: "Pedro",
      email: "p@ex.com",
    });
    expect(queryMock.mock.calls[0][1]).toEqual(["Pedro", "p@ex.com", "hash"]);
  });

  test("Email duplicado vira ValidationError", async () => {
    queryMock.mockRejectedValueOnce(Object.assign(new Error("dup"), { code: "23505" }));
    await expect(user.create(novo)).rejects.toBeInstanceOf(ValidationError);
  });

  test("Outros erros do banco são propagados", async () => {
    const erro = new Error("conexão perdida");
    queryMock.mockRejectedValueOnce(erro);
    await expect(user.create(novo)).rejects.toBe(erro);
  });
});

describe("user.findOneById()", () => {
  test("Lança NotFoundError quando o id não existe", async () => {
    queryMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    await expect(user.findOneById("x")).rejects.toBeInstanceOf(NotFoundError);
  });
});
