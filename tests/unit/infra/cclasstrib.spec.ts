// @vitest-environment node

import { existsSync } from "node:fs";
import readXlsxFile, { readSheetNames } from "read-excel-file/node";
import {
  abaDosCodigos,
  conferirCClassTrib,
  lerCClassTrib,
  versaoDoArquivo,
} from "~/infra/cclasstrib.js";

const CABECALHO = [
  "CST-IBS/CBS", "Descrição CST-IBS/CBS", "cClassTrib", "Nome cClassTrib", "Descrição cClassTrib",
  "LC Redação", "LC 214/25", "Tipo de Alíquota", "pRedIBS", "pRedCBS", "dIniVig", "dFimVig",
  "indNFe", "indNFCe", "ANEXO",
];
const linha = (cst: string, codigo: string, nome: string, red: number, anexo: number | null, nfe = 1, nfce = 1) => [
  cst, "desc", codigo, nome, `${nome}.`, null, "Art. 1", "Padrão", red, red,
  new Date("2026-01-01T00:00:00Z"), null, nfe, nfce, anexo,
];

describe("lerCClassTrib()", () => {
  test("Lê os códigos pelo cabeçalho, com zeros, reduções, anexo e documentos", () => {
    // o Excel pode entregar o CST como número
    const itens = lerCClassTrib([
      CABECALHO,
      linha("000", "000001", "Tributação integral", 0, null),
      [...linha("200", "200035", "Higiene e limpeza (Anexo VIII)", 60, 8)],
      linha("200", "200005", "Dispositivos médicos para órgãos públicos", 100, 4, 1, 0),
      linha("000", "000002", "Exploração de via", 0, 90111, 0, 0),
      [null, null, null],
    ]);
    expect(itens).toHaveLength(4);
    expect(itens[1]).toEqual({
      codigo: "200035",
      cst: "200",
      nome: "Higiene e limpeza (Anexo VIII)",
      descricao: "Higiene e limpeza (Anexo VIII).",
      lc: "Art. 1",
      tipoAliquota: "Padrão",
      pRedIbs: 60,
      pRedCbs: 60,
      anexo: 8,
      nfe: true,
      nfce: true,
      inicioVigencia: "2026-01-01",
      fimVigencia: null,
    });
    // códigos internos de artigo (90111) não são anexo
    expect(itens[3].anexo).toBeNull();
    expect(itens[2]).toMatchObject({ nfe: true, nfce: false });
  });

  test("Planilha sem as colunas avisa que não parece a tabela", () => {
    expect(() => lerCClassTrib([["A", "B"]])).toThrow(/não parece a tabela cClassTrib/);
  });
});

describe("conferirCClassTrib()", () => {
  const item = (codigo: string, cst: string) => ({ codigo, cst });
  const muitos = Array.from({ length: 60 }, (_, k) => item(`2000${String(k).padStart(2, "0")}`, "200"));

  test("Tabela coerente: sem erros", () => {
    expect(conferirCClassTrib([item("000001", "000"), ...muitos])).toEqual([]);
  });

  test("Acusa CST diferente do início do código, repetidos, ausência do 000001 e poucos códigos", () => {
    expect(conferirCClassTrib([item("200035", "000"), item("200035", "200")])).toEqual([
      "Só 2 códigos lidos",
      "cClassTrib 200035 não começa pelo CST 000",
      "cClassTrib repetido: 200035",
      "Falta o 000001 (tributação integral)",
    ]);
  });
});

test("versaoDoArquivo() e abaDosCodigos()", () => {
  expect(versaoDoArquivo("Tabela IT 2025.002 v.1.71 - cClassTrib.xlsx")).toBe("1.71");
  expect(versaoDoArquivo("outra.xlsx")).toBeNull();
  expect(abaDosCodigos(["CST 2026-09-01", "cClass 2026-09-01", "tpDoacao"])).toBe("cClass 2026-09-01");
});

const REAL = "assets/Tabela IT 2025.002 v.1.71 - cClassTrib.xlsx";
describe.skipIf(!existsSync(REAL))("Planilha real (v1.71)", () => {
  test("173 códigos, sem erros, anexo VIII → 200035", async () => {
    const aba = abaDosCodigos(await readSheetNames(REAL));
    const itens = lerCClassTrib(await readXlsxFile(REAL, { sheet: aba }));
    expect(itens).toHaveLength(173);
    expect(conferirCClassTrib(itens)).toEqual([]);
    expect(itens.filter((i: any) => i.anexo === 8 && i.nfe).map((i: any) => i.codigo)).toEqual(["200035"]);
  });
});
