// @vitest-environment node

import {
  INTERVALO_REVALIDACAO_MS,
  decidirNavegacao,
  precisaRevalidar,
  redirectSeguro,
} from "~/utils/navegacao";

describe("redirectSeguro()", () => {
  test.each([
    ["/corrigir-icms", "/corrigir-icms"],
    ["/siafw/cadastrar?x=1", "/siafw/cadastrar?x=1"],
    ["//site-malicioso.com", "/"],
    ["/\\site-malicioso.com", "/"],
    ["https://site-malicioso.com", "/"],
    ["javascript:alert(1)", "/"],
    ["corrigir-icms", "/"],
    ["", "/"],
    [undefined, "/"],
    [["/a", "/b"], "/"],
  ])("%j → %s", (valor, esperado) => {
    expect(redirectSeguro(valor)).toBe(esperado);
  });
});

describe("precisaRevalidar()", () => {
  const agora = 1_000_000_000;

  test("Sem usuário sempre revalida", () => {
    expect(precisaRevalidar({ temUsuario: false, validadoEm: agora, agora })).toBe(true);
  });

  test("Validado há menos de 5 min não revalida", () => {
    expect(
      precisaRevalidar({ temUsuario: true, validadoEm: agora - 60_000, agora }),
    ).toBe(false);
  });

  test("Validado há mais de 5 min revalida", () => {
    expect(
      precisaRevalidar({
        temUsuario: true,
        validadoEm: agora - INTERVALO_REVALIDACAO_MS - 1,
        agora,
      }),
    ).toBe(true);
  });
});

describe("decidirNavegacao()", () => {
  const usuario = { features: [] as string[] };
  const fiscal = { features: ["fiscal"] };
  const base = {
    publica: false,
    usuario,
    resultado: "ok" as const,
    estavaLogado: true,
    destino: "/corrigir-icms",
  };

  test("Página pública segue mesmo sem usuário", () => {
    expect(
      decidirNavegacao({ ...base, publica: true, usuario: undefined, estavaLogado: false }),
    ).toEqual({ tipo: "seguir" });
  });

  test("Página pública segue mesmo com a API fora do ar", () => {
    expect(
      decidirNavegacao({ ...base, publica: true, usuario: undefined, resultado: "indisponivel" }),
    ).toEqual({ tipo: "seguir" });
  });

  test("Privada sem usuário vai para a home com redirect", () => {
    expect(
      decidirNavegacao({ ...base, usuario: undefined, resultado: "invalida", estavaLogado: false }),
    ).toEqual({ tipo: "redirecionar", path: "/", query: { redirect: "/corrigir-icms" } });
  });

  test("Sessão que caiu durante o uso avisa que expirou", () => {
    expect(
      decidirNavegacao({ ...base, usuario: undefined, resultado: "invalida", estavaLogado: true }),
    ).toEqual({
      tipo: "redirecionar",
      path: "/",
      query: { redirect: "/corrigir-icms", sessao: "expirada" },
    });
  });

  test("API fora do ar sem usuário mostra erro 503", () => {
    expect(
      decidirNavegacao({
        ...base,
        usuario: undefined,
        resultado: "indisponivel",
        estavaLogado: false,
      }),
    ).toEqual({ tipo: "erro", statusCode: 503 });
  });

  test("API fora do ar com usuário já carregado segue", () => {
    expect(decidirNavegacao({ ...base, resultado: "indisponivel" })).toEqual({
      tipo: "seguir",
    });
  });

  test("Privada sem permissão exigida segue para qualquer logado", () => {
    expect(decidirNavegacao({ ...base, destino: "/siafw/cadastrar" })).toEqual({
      tipo: "seguir",
    });
  });

  test("Sem a permissão exigida volta para a home", () => {
    expect(decidirNavegacao({ ...base, permissoes: ["fiscal"] })).toEqual({
      tipo: "redirecionar",
      path: "/",
    });
  });

  test("Com a permissão exigida segue", () => {
    expect(
      decidirNavegacao({ ...base, usuario: fiscal, permissoes: ["fiscal"] }),
    ).toEqual({ tipo: "seguir" });
  });
});
