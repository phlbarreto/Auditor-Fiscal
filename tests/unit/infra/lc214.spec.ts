// @vitest-environment node

import { existsSync, readFileSync } from "node:fs";
import {
  codigosDoTexto,
  conferirLc214,
  inclusoesEExcecoes,
  lerAnexosLc214,
} from "~/infra/lc214.js";

const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI"];
const tr = (...celulas: string[]) => `<tr>${celulas.map((c) => `<td><p>${c}</p></td>`).join("")}</tr>`;
const anexo = (romano: string, titulo: string, linhas: string[]) =>
  `<p align="center">ANEXO ${romano}</p><p>${titulo}</p><table>${tr("ITEM", "DESCRIÇÃO", "NCM/SH")}${linhas.join("")}</table>`;

// Texto no formato do Planalto, com os 16 anexos (só os de bens têm conteúdo)
const CONTEUDO: Record<string, string> = {
  I: anexo("I", "PRODUTOS DESTINADOS À ALIMENTAÇÃO HUMANA SUBMETIDOS À REDUÇÃO A ZERO", [
    tr("1", "Arroz das subposições 1006.20 e 1006.30 e do código 1006.40.00 da NCM/SH"),
    tr("2", "Café da posição 09.01 da NCM/SH<strike> e chá do código 0902.10.00</strike>"),
  ]),
  IV: anexo("IV", "DISPOSITIVOS MÉDICOS SUBMETIDOS À REDUÇÃO DE 60%", [
    tr("1", "Bolsa para drenagem", "3926.90.30"),
  ]),
  VIII: anexo("VIII", "PRODUTOS DE HIGIENE PESSOAL E LIMPEZA", [
    tr("5", "Água sanitária classificada no código 3808.94.19 da NCM/SH"),
  ]),
  V: anexo("V", "DISPOSITIVOS DE ACESSIBILIDADE", [tr("1", "Barra de apoio", "8302.41.00")]),
  VI: anexo("VI", "COMPOSIÇÕES PARA NUTRIÇÃO ENTERAL", [tr("21", "Bicarbonato de sódio", "2836.30.00")]),
  VII: anexo("VII", "ALIMENTOS DESTINADOS AO CONSUMO HUMANO", [tr("3", "Mel natural do código 0409.00.00 da NCM/SH")]),
  IX: anexo("IX", "INSUMOS AGROPECUÁRIOS", [tr("2", "Fertilizantes", "Capítulo 31 3824.99.77")]),
  XIII: anexo("XIII", "DISPOSITIVOS DE ACESSIBILIDADE (ZERO)", [tr("1", "Barra de apoio", "8302.41.00")]),
  XII: anexo("XII", "DISPOSITIVOS MÉDICOS SUBMETIDOS À REDUÇÃO A ZERO", [
    tr("1", "Aparelhos de eletrodiagnóstico", ""),
    tr("1.1", "Eletrocardiógrafos", "9018.11.00"),
    `<tr><td rowspan="2"><p>7</p></td><td rowspan="2"><p>Aparelhos de raio X, exceto os do código 9022.19.91</p></td><td><p>9022.13</p></td></tr>`,
    `<tr><td><p>9022.14</p></td></tr>`,
  ]),
  XIV: anexo("XIV", "(Revogado pela Lei Complementar nº 227, de 2026) MEDICAMENTOS", [
    tr("1", "ABACAVIR", "3004.90.69"),
  ]),
  XV: anexo("XV", "PRODUTOS HORTÍCOLAS, FRUTAS E OVOS", [
    tr("2", "Produtos hortícolas das posições 07.01, 07.02.00.00 e 07.09, exceto os cogumelos da subposição 0709.5 e do código 0710.80.00 da NCM/SH"),
  ]),
};
const HTML = `<html><body>${ROMANOS.map((r) => CONTEUDO[r] ?? anexo(r, `OUTRO ANEXO ${r}`, [])).join("")}</body></html>`;

describe("Códigos citados no texto", () => {
  test("codigosDoTexto(): com ponto, posições de 2+2 dígitos e capítulos", () => {
    expect(codigosDoTexto("subposições 1006.20 e 1006.30 e do código 1006.40.00")).toEqual(["100620", "100630", "10064000"]);
    expect(codigosDoTexto("posições 07.01, 07.02.00.00 e Capítulo 31")).toEqual(["0701", "07020000", "31"]);
    // sem ponto só na coluna NCM/SH (no texto seria ano, número de lei...)
    expect(codigosDoTexto("Lei de 2021")).toEqual([]);
    expect(codigosDoTexto("3101 2523", { semPonto: true })).toEqual(["3101", "2523"]);
  });

  test("inclusoesEExcecoes(): o que vem depois de 'exceto' no mesmo trecho é exceção", () => {
    expect(
      inclusoesEExcecoes(
        "Crustáceos (exceto lagostas) e moluscos: a) 0306.1 e 0306.3, exceto a subposição 0306.11; b) 0307.31.00",
      ),
    ).toEqual({ inclusoes: ["03061", "03063", "03073100"], excecoes: ["030611"] });
  });
});

describe("lerAnexosLc214()", () => {
  const { anexos, itens } = lerAnexosLc214(HTML);
  const item = (a: number, n: string) => itens.find((i: any) => i.anexo === a && i.item === n);

  test("Só os anexos de bens; o revogado fica marcado e sem itens", () => {
    expect(anexos.map((a: any) => a.romano)).toEqual(["I", "IV", "V", "VI", "VII", "VIII", "IX", "XII", "XIII", "XIV", "XV"]);
    expect(anexos.find((a: any) => a.romano === "XIV")).toMatchObject({ revogado: true, titulo: "MEDICAMENTOS" });
    expect(itens.some((i: any) => i.anexo === 14)).toBe(false);
  });

  test("NCM na descrição (sem coluna) e texto riscado removido", () => {
    expect(item(1, "1").ncms).toEqual(["100620", "100630", "10064000"]);
    expect(item(1, "2")).toMatchObject({ ncms: ["0901"], descricao: "Café da posição 09.01 da NCM/SH" });
  });

  test("Coluna NCM/SH, capítulo e finalidade do anexo", () => {
    expect(item(4, "1")).toMatchObject({ ncms: ["39269030"], ncmTexto: "3926.90.30" });
    expect(item(9, "2").ncms).toEqual(["38249977", "31"]);
    expect(anexos.find((a: any) => a.numero === 9).finalidade).toBe("insumos agropecuários e aquícolas");
    expect(anexos.find((a: any) => a.numero === 8).finalidade).toBeNull();
  });

  test("Subitens levam o grupo; rowspan junta os NCMs; exceções do item", () => {
    expect(item(12, "1").titulo).toBe(true);
    expect(item(12, "1.1")).toMatchObject({ grupo: "Aparelhos de eletrodiagnóstico", ncms: ["90181100"] });
    expect(item(12, "7")).toMatchObject({ ncms: ["902213", "902214"], excecoes: ["90221991"], grupo: null });
    expect(item(15, "2")).toMatchObject({
      ncms: ["0701", "07020000", "0709"],
      excecoes: ["07095", "07108000"],
    });
  });

  test("Texto que não é a LC 214", () => {
    expect(() => lerAnexosLc214("<p>ANEXO I</p>")).toThrow(/não parece o texto da LC 214/);
  });
});

describe("conferirLc214()", () => {
  test("Código inexistente na Tabela NCM é aviso; item sem NCM é erro", () => {
    const lido = lerAnexosLc214(HTML);
    const r = conferirLc214(lido, (c: string) => c !== "38249977");
    expect(r.erros).toEqual([]);
    expect(r.avisos).toEqual([
      "Códigos citados na lei que não existem na Tabela NCM vigente: Anexo IX item 2: 38249977",
    ]);

    const semNcm = { ...lido, itens: [...lido.itens, { anexo: 8, item: "9", titulo: false, ncms: [], excecoes: [] }] };
    expect(conferirLc214(semNcm, () => true).erros).toEqual(["Itens sem NCM: Anexo VIII item 9"]);
  });
});

const REAL = "assets/lcp214.htm";
describe.skipIf(!existsSync(REAL))("Texto real da LC 214 (assets/lcp214.htm)", () => {
  test("10 anexos de bens vigentes, 327 itens, sem erros", () => {
    const html = new TextDecoder("windows-1252").decode(readFileSync(REAL));
    const lido = lerAnexosLc214(html);
    expect(lido.anexos.filter((a: any) => !a.revogado)).toHaveLength(10);
    expect(lido.itens.filter((i: any) => !i.titulo)).toHaveLength(327);
    expect(conferirLc214(lido, () => true).erros).toEqual([]);
    expect(lido.itens.find((i: any) => i.anexo === 8 && i.item === "5").ncms).toEqual(["38089419"]);
  });
});
