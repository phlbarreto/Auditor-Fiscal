// @vitest-environment node

import { hashPass, comparePassword } from "~/models/password.js";

describe("hashPass()", () => {
  test("Deve retornar um password hash", async () => {
    const password = "minha-senha-super-secreta";
    const hashedPassword = await hashPass(password);

    expect(password).not.toBe(hashedPassword);
    expect(hashedPassword).toMatch(/^\$2[aby]\$\d{2}\$/);
  });

  test("Gera hash diferente para a mesma senha", async () => {
    const password = "senha-secreta";
    const hash1 = await hashPass(password);
    const hash2 = await hashPass(password);
    expect(hash1).not.toBe(hash2);
  });

  test("Gera hash para senha vazia", async () => {
    const hash = await hashPass("");
    expect(hash).toMatch(/^\$2[aby]\$\d{2}\$/);
  });

  test("Propaga erro quando o bcrypt falha", async () => {
    const bcrypt = await import("bcrypt");

    vi.mock("bcrypt", { spy: true });
    vi.mocked(bcrypt.genSalt).mockRejectedValueOnce(
      new Error("Falha interna bcrypt"),
    );

    await expect(hashPass("teste")).rejects.toThrow("Falha interna bcrypt");
  });
});

describe("comparePassword()", () => {
  test("Retorna true quando a senha corresponde ao hash", async () => {
    const senha = "secret-password";
    const hash = await hashPass(senha);

    const resultado = await comparePassword(senha, hash);

    expect(resultado).toBe(true);
  });

  test("Retorna false quando senha nao corresponde", async () => {
    const hash = await hashPass("SenhaCorreta");

    const resultado = await comparePassword("SenhaErrada", hash);

    expect(resultado).toBe(false);
  });

  test("retorna false ao comparar com hash malformado, sem lançar exceção", async () => {
    const resultado = await comparePassword("qualquer", "hash-invalido");
    expect(resultado).toBe(false);
  });

  test("Propaga erro quando o bcrypt falha", async () => {
    const bcrypt = await import("bcrypt");

    vi.mock("bcrypt", { spy: true });
    vi.mocked(bcrypt.compare).mockRejectedValueOnce(
      new Error("Falha interna bcrypt"),
    );

    await expect(comparePassword("test", "teste")).rejects.toThrow(
      "Falha interna bcrypt",
    );
  });
});
