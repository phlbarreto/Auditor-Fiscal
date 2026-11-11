// @vitest-environment node

import { dataIso, lerTabelaNcm, limparDescricao } from "~/infra/ncm-tabela.js";

const item = (Codigo: string, Descricao: string) => ({
  Codigo,
  Descricao,
  Data_Inicio: "01/04/2022",
  Data_Fim: "31/12/9999",
  Tipo_Ato_Ini: "Res Gecex",
  Numero_Ato_Ini: "272",
  Ano_Ato_Ini: "2021",
});

const tabela = {
  Data_Ultima_Atualizacao_NCM: "Vigente em 10/11/2026",
  Ato: "Resolução Gecex nº 926/2026",
  Nomenclaturas: [
    item("01", "Animais vivos."),
    item("01.01", "Cavalos, asininos e muares, vivos."),
    item("0101.2", "- Cavalos:"),
    item("0101.21.00", "-- Reprodutores de raça pura"),
    item("0101.30.00", "- Asininos"),
  ],
};

describe("lerTabelaNcm()", () => {
  test("Lê versão, ato e itens com o caminho completo da hierarquia", () => {
    const { vigencia, ato, itens } = lerTabelaNcm(tabela);
    expect(vigencia).toBe("Vigente em 10/11/2026");
    expect(ato).toBe("Resolução Gecex nº 926/2026");
    expect(itens).toHaveLength(5);
    expect(itens[3]).toEqual({
      codigo: "01012100",
      codigoFormatado: "0101.21.00",
      nivel: 8,
      descricao: "Reprodutores de raça pura",
      caminho:
        "Animais vivos. > Cavalos, asininos e muares, vivos. > Cavalos > Reprodutores de raça pura",
      dataInicio: "2022-04-01",
      dataFim: "9999-12-31",
      ato: "Res Gecex 272/2021",
    });
    // Sem o nível de 5 dígitos ("0101.3"), o caminho pula direto
    expect(itens[4].caminho).toBe(
      "Animais vivos. > Cavalos, asininos e muares, vivos. > Asininos",
    );
  });

  test("Aceita o texto do arquivo com BOM", () => {
    const texto = "﻿" + JSON.stringify(tabela);
    expect(lerTabelaNcm(texto).itens).toHaveLength(5);
  });

  test("Recusa arquivo que não é a tabela do Siscomex", () => {
    expect(() => lerTabelaNcm({ outra: [] })).toThrow(/Nomenclaturas/);
  });

  test("Recusa código com tamanho inesperado", () => {
    expect(() =>
      lerTabelaNcm({ ...tabela, Nomenclaturas: [item("123", "x")] }),
    ).toThrow(/tamanho inesperado/);
  });
});

describe("helpers", () => {
  test("dataIso converte dd/mm/aaaa", () => {
    expect(dataIso("31/12/9999")).toBe("9999-12-31");
    expect(() => dataIso("2022-04-01")).toThrow();
  });

  test("limparDescricao tira os traços de nível e os dois-pontos", () => {
    expect(limparDescricao("-- Outros:")).toBe("Outros");
    expect(limparDescricao("Animais vivos.")).toBe("Animais vivos.");
  });
});
