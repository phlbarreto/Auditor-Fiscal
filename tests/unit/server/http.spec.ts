// @vitest-environment node

import { z } from "zod";
import type { H3Event } from "h3";
import {
  InternalServerError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "~/infra/errors";
import {
  comErrosDeNegocio,
  exigirPermissao,
  usuarioLogado,
  validar,
} from "~/server/utils/http";

const evento = (auth?: any) => ({ context: { auth } }) as unknown as H3Event;

describe("usuarioLogado()", () => {
  test("Devolve o contexto de autenticação", () => {
    const auth = { userId: "u1", sessionId: "s1", features: [] };
    expect(usuarioLogado(evento(auth))).toBe(auth);
  });

  test("Sem autenticação lança 401", () => {
    expect(() => usuarioLogado(evento())).toThrow(
      expect.objectContaining({ statusCode: 401 }),
    );
  });
});

describe("exigirPermissao()", () => {
  test("Permite quando o usuário tem a permissão", () => {
    const auth = { userId: "u1", sessionId: "s1", features: ["adm_site"] };
    expect(exigirPermissao(evento(auth), "adm_site")).toBe(auth);
  });

  test("Sem a permissão lança 403", () => {
    const auth = { userId: "u1", sessionId: "s1", features: [] };
    expect(() => exigirPermissao(evento(auth), "adm_site")).toThrow(
      expect.objectContaining({ statusCode: 403 }),
    );
  });

  test("Sem login lança 401 (antes de checar permissão)", () => {
    expect(() => exigirPermissao(evento(), "adm_site")).toThrow(
      expect.objectContaining({ statusCode: 401 }),
    );
  });
});

describe("validar()", () => {
  const schema = z.object({ nome: z.string().min(1) });

  test("Devolve os dados válidos", () => {
    expect(validar(schema, { nome: "a" })).toEqual({ nome: "a" });
  });

  test("Dados inválidos lançam 400 com os erros", () => {
    try {
      validar(schema, { nome: "" });
      expect.unreachable();
    } catch (error: any) {
      expect(error.statusCode).toBe(400);
      expect(error.data.erros).toContain("nome");
    }
  });
});

describe("comErrosDeNegocio()", () => {
  const status = async (erro: unknown) => {
    try {
      await comErrosDeNegocio(() => Promise.reject(erro));
    } catch (e: any) {
      return e;
    }
  };

  test("Devolve o resultado da ação", async () => {
    await expect(comErrosDeNegocio(async () => 42)).resolves.toBe(42);
  });

  test.each([
    [new ValidationError({ message: "v", action: "a" }), 400],
    [new UnauthorizedError({ message: "u", action: "a" }), 401],
    [new NotFoundError({ message: "n", action: "a" }), 404],
  ])("Traduz %s para o status correspondente", async (erro, esperado) => {
    const e = await status(erro);
    expect(e.statusCode).toBe(esperado);
    expect(e.message).toBe(erro.message);
    expect(e.data).toEqual({ action: "a" });
  });

  test("Erro inesperado vira 500 sem expor a mensagem interna", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const e = await status(new Error("senha do banco: 123"));
    expect(e.statusCode).toBe(500);
    expect(e.message).not.toContain("senha");
  });

  test("InternalServerError também vira 500 genérico", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const e = await status(new InternalServerError({ cause: "x" }));
    expect(e.statusCode).toBe(500);
  });
});
