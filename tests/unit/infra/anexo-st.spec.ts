// @vitest-environment node

import { existsSync, readFileSync } from "node:fs";
import {
  codigosNcm,
  compararItens,
  conferirAnexo,
  extrairTrechos,
  lerAnexo,
  restricaoDoItem,
  tituloDoSegmento,
} from "~/infra/anexo-st.js";

// Trechos de texto com a posição (x, y a partir do topo), como o pdfjs entrega
const t = (p: number, x: number, y: number, s: string) => ({ p, x, y, s });

const cabecalho = [
  t(1, 183, 120, "REDAÇÃO VIGENTE ANO 2026, A PARTIR DE 01/01/2026"),
  t(1, 56, 270, "Nota:"),
  t(1, 83, 270, "Modificações promovidas pelos:"),
  t(1, 56, 282, "Decretos nºs 24.540/26,"),
  t(1, 56, 293, "Protocolos ICMS nºs 84/25;"),
  t(1, 606, 371, "MVA ajustada aplicada"),
  t(1, 467, 376, "Acordo Interestadual/Estados"),
  t(1, 62, 381, "ITEM"),
  t(1, 112, 381, "CEST"),
  t(1, 162, 381, "NCM/SH"),
  t(1, 302, 381, "DESCRIÇÃO"),
];

const pdf = [
  ...cabecalho,
  // título do segmento, com texto de uma nota vizinha no mesmo bloco
  t(1, 68, 410, "1.0"),
  t(1, 278, 410, "BEBIDAS:"),
  // item centralizado na célula: NCM e descrição em duas linhas
  t(1, 68, 450, "1.1"),
  t(1, 106, 450, "03.003.00"),
  t(1, 168, 445, "2201.1 e"),
  t(1, 168, 455, "2201.9"),
  t(1, 230, 445, "Água mineral, em"),
  t(1, 230, 455, "copo descartável"),
  t(1, 460, 450, "Prot. ICMS 11/91 - Todos"),
  t(1, 615, 450, "158,42% (Alíq. 4%)"),
  t(1, 720, 450, "114%"),
  // nota e redação anterior (texto entre aspas): descartados
  t(1, 53, 480, "Nota: A redação atual da coluna Acordo..."),
  t(1, 53, 490, "Redação anterior, efeitos até 31/12/25:"),
  t(1, 460, 500, "“Prot. ICMS 11/91 - Todos, exceto MG”"),
  // NCM com ponto final e nome entre aspas na descrição
  t(1, 68, 530, "1.2"),
  t(1, 106, 530, "03.004.00"),
  t(1, 168, 530, "1902.11."),
  t(1, 230, 525, "Massas do tipo"),
  t(1, 230, 535, "“Starter”"),
  t(1, 596, 546, "decreto_2012_13780_ricms_anexo_1_vigente_2026"),
  // página 2: o fim da descrição do 1.2, depois o 1.3
  t(2, 230, 60, "derivadas de trigo"),
  t(2, 68, 120, "1.3"),
  t(2, 106, 120, "10.006.00"),
  t(2, 172, 120, "3917"),
  t(2, 230, 115, "Tubos de plásticos, para"),
  t(2, 230, 125, "uso na construção"),
  // tabela repetida (redação anterior sem aspas): numeração volta
  t(2, 53, 160, "Redação anterior, efeitos até 31/12/25:"),
  t(2, 68, 200, "1.1"),
  t(2, 168, 200, "9999"),
  // segmento novo e item revogado ("Revogado" na coluna CEST)
  t(2, 68, 260, "2.0"),
  t(2, 278, 260, "MATERIAIS DE CONSTRUÇÃO:"),
  t(2, 68, 290, "2.1"),
  t(2, 106, 290, "Revogado"),
];

describe("lerAnexo()", () => {
  const anexo = lerAnexo(pdf);
  const item = (n: string) => anexo.itens.find((i: any) => i.item === n);

  test("Lê a redação vigente e as modificações do cabeçalho", () => {
    expect(anexo.vigencia).toBe("REDAÇÃO VIGENTE ANO 2026, A PARTIR DE 01/01/2026");
    expect(anexo.ato).toBe(
      "Modificações promovidas pelos: Decretos nºs 24.540/26, Protocolos ICMS nºs 84/25;",
    );
  });

  test("Monta cada linha pela posição: CEST, NCMs, descrição, acordo e MVAs", () => {
    expect(item("1.1")).toMatchObject({
      segmento: "BEBIDAS",
      cest: "03.003.00",
      ncmTexto: "2201.1 e 2201.9",
      ncms: ["22011", "22019"],
      descricao: "Água mineral, em copo descartável",
      acordos: "Prot. ICMS 11/91 - Todos",
      mvaAjustada: "158,42% (Alíq. 4%)",
      mvaOriginal: "114%",
    });
  });

  test("Descarta notas, redação anterior entre aspas e a tabela repetida", () => {
    expect(anexo.itens.map((i: any) => i.item)).toEqual(["1.0", "1.1", "1.2", "1.3", "2.0", "2.1"]);
    expect(anexo.descartados).toEqual(["1.1"]);
    expect(anexo.itens.flatMap((i: any) => i.ncms)).not.toContain("9999");
    expect(item("1.1").acordos).not.toContain("exceto MG");
  });

  test("Aceita NCM com ponto final e mantém nomes entre aspas na descrição", () => {
    expect(item("1.2").ncms).toEqual(["190211"]);
    expect(item("1.2").descricao).toBe("Massas do tipo “Starter” derivadas de trigo");
  });

  test("Linha que continua na página seguinte volta para o item anterior", () => {
    expect(item("1.3").descricao).toBe("Tubos de plásticos, para uso na construção");
  });

  test("Títulos de segmento e itens revogados", () => {
    expect(item("2.0")).toMatchObject({ titulo: true, descricao: "MATERIAIS DE CONSTRUÇÃO" });
    expect(item("2.1")).toMatchObject({
      revogado: true,
      cest: null,
      segmento: "MATERIAIS DE CONSTRUÇÃO",
    });
  });

  test("Sem o cabeçalho da tabela, avisa que o PDF não parece o anexo", () => {
    expect(() => lerAnexo([t(1, 100, 100, "outro documento")])).toThrow(/Cabeçalho da tabela/);
  });
});

describe("conferirAnexo()", () => {
  const base = (item: string, ncms: string[], extra = {}) => ({
    item,
    titulo: false,
    revogado: false,
    ncms,
    ncmTexto: ncms.join(" e "),
    descricao: "X",
    ...extra,
  });
  const muitos = Array.from({ length: 60 }, (_, k) => base(`5.${k + 1}`, ["2201"]));

  test("Extração coerente: sem erros", () => {
    expect(conferirAnexo({ itens: muitos }, () => true).erros).toEqual([]);
  });

  test("Acusa NCM fora da tabela oficial, saltos de numeração, item sem NCM e poucos itens", () => {
    const itens = [
      base("1.1", ["2201", "9999"]),
      base("1.2", []),
      base("1.4", ["2202"]),
    ];
    const { erros } = conferirAnexo({ itens }, (c: string) => c !== "9999");
    expect(erros).toEqual([
      "Só 3 itens lidos: o layout do PDF mudou?",
      "NCM que não existe na Tabela NCM oficial: 1.1: 9999",
      "Numeração com saltos: 1.2 → 1.4",
      "Itens sem NCM: 1.2",
    ]);
  });

  test("Item que remete a outro anexo fica fora da comparação, com aviso", () => {
    const itens = [base("1.0", [], { titulo: true }), base("1.1", []), ...muitos];
    const r = conferirAnexo(
      { itens, remissoes: ["Ver o Anexo II (CEST) do Conv. ICMS 142/18"] },
      () => true,
    );
    expect(r.erros).toEqual([]);
    expect(r.naoCobertos).toEqual(["1.1"]);
    expect(r.avisos[0]).toContain("Ver o Anexo II (CEST) do Conv. ICMS 142/18");
  });
});

describe("restricaoDoItem()", () => {
  test.each([
    ["Cal", ["Cal viva, cal apagada e cal hidráulica"], []],
    ["Abraçadeiras", ["Obras de ferro ou aço > Outras obras de ferro ou aço"], ["abraçadeiras"]],
    [
      "Tubos, e seus acessórios, de plásticos, para uso na construção",
      ["Plásticos e suas obras > Tubos e seus acessórios (por exemplo, juntas), de plásticos"],
      ["construção"],
    ],
    // embalagem e exceção que remete a outro CEST não restringem a ST
    [
      "Águas minerais em copo descartável, exceto as classificadas no CEST 03.003.00",
      ["Águas, incluindo as águas minerais e as águas gaseificadas"],
      [],
    ],
  ])("%s", (descricao, oficiais, esperado) => {
    expect(restricaoDoItem(descricao, oficiais)).toEqual(esperado);
  });
});

describe("Auxiliares", () => {
  test("codigosNcm() separa a lista do anexo", () => {
    expect(codigosNcm("3919, 3920 e 3921")).toEqual(["3919", "3920", "3921"]);
    expect(codigosNcm("4015.12 4015.19")).toEqual(["401512", "401519"]);
  });

  test("compararItens() compara a numeração do anexo", () => {
    expect(compararItens("3.10", "3.9")).toBeGreaterThan(0);
    expect(compararItens("3.3.1", "3.3")).toBeGreaterThan(0);
    expect(compararItens("9.1", "9.16")).toBeLessThan(0);
  });

  test("tituloDoSegmento() fica com o trecho em maiúsculas", () => {
    expect(tituloDoSegmento("origem o Estado de São Paulo; CERVEJAS, CHOPE E ÁGUA:")).toBe(
      "CERVEJAS, CHOPE E ÁGUA",
    );
  });
});

// Regressão com o PDF real (não versionado): só roda se estiver em assets/
const PDF_REAL = "assets/anexo1-2026.pdf";
describe.skipIf(!existsSync(PDF_REAL))("Anexo 1 real (assets/anexo1-2026.pdf)", () => {
  test("Lê todos os itens vigentes e descarta a redação anterior", { timeout: 60_000 }, async () => {
    const anexo = lerAnexo(await extrairTrechos(readFileSync(PDF_REAL)));
    const comNcm = anexo.itens.filter((i: any) => i.ncms.length);
    expect(anexo.itens).toHaveLength(327);
    expect(anexo.descartados).toHaveLength(32);
    expect(comNcm.reduce((s: number, i: any) => s + i.ncms.length, 0)).toBe(325);
    expect(anexo.itens.find((i: any) => i.item === "7.4").descricao).toBe("“Starter”");
    expect(anexo.itens.find((i: any) => i.item === "8.6")).toMatchObject({
      cest: "10.006.00",
      ncms: ["3917"],
    });
  });
});
