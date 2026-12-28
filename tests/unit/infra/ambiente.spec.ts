// @vitest-environment node

import { arquivoDoArgv, carregarEnv, errosDoAmbiente } from "~/infra/ambiente.js";

const valido = {
  DATABASE_URL: "postgres://auditor:auditor_local@localhost:5433/auditor_local",
  SEED_NOME: "Administrador",
  SEED_EMAIL: "admin@exemplo.com",
  SEED_SENHA: "senha-forte",
};

describe("arquivoDoArgv()", () => {
  test.each([
    [["node", "seed.js"], ".env"],
    [["node", "seed.js", "--homolog"], ".env.homolog"],
    [["node", "seed.js", "--producao"], ".env.producao"],
  ])("%j → %s", (argv, esperado) => {
    expect(arquivoDoArgv(argv)).toBe(esperado);
  });
});

describe("carregarEnv()", () => {
  test("Arquivo inexistente lança erro orientando a copiar o .env.example", () => {
    expect(() => carregarEnv(".env.nao-existe")).toThrow(/\.env\.example/);
  });
});

describe("errosDoAmbiente()", () => {
  test("Ambiente completo não tem erros", () => {
    expect(errosDoAmbiente(valido)).toEqual([]);
  });

  test("Ambiente vazio lista todas as variáveis que faltam", () => {
    expect(errosDoAmbiente({})).toEqual([
      "DATABASE_URL não preenchida",
      "SEED_EMAIL não preenchido",
      "SEED_SENHA não preenchida",
      "SEED_NOME não preenchido",
    ]);
  });

  test.each([
    [{ DATABASE_URL: "não é url" }, "DATABASE_URL inválida"],
    [{ SEED_EMAIL: "sem-arroba" }, "SEED_EMAIL inválido"],
    [{ SEED_SENHA: "curta" }, "SEED_SENHA deve ter de 8 a 72 caracteres"],
    [{ SEED_SENHA: "x".repeat(73) }, "SEED_SENHA deve ter de 8 a 72 caracteres"],
    [{ SEED_NOME: "   " }, "SEED_NOME não preenchido"],
    [{ SEED_NOME: "x".repeat(31) }, "SEED_NOME deve ter no máximo 30 caracteres"],
  ])("%j → %s", (alteracao, erro) => {
    expect(errosDoAmbiente({ ...valido, ...alteracao })).toEqual([erro]);
  });
});
