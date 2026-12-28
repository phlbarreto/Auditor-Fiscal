// @vitest-environment node

import { query } from "~/infra/database";
import nfe from "~/models/nfe";
import type { NotaValidada } from "~/server/schemas/nfe";

vi.mock("~/infra/database", () => ({ query: vi.fn() }));

const queryMock = vi.mocked(query);
const resultado = (rows: any[]) =>
  ({ rows, rowCount: rows.length }) as Awaited<ReturnType<typeof query>>;

const item = (nItem: number) => ({
  nItem,
  codigo: `C${nItem}`,
  gtin: null,
  gtinTrib: null,
  descricao: `PRODUTO ${nItem}`,
  ncm: "02011000",
  cest: null,
  extipi: null,
  cfop: "6102",
  unidade: "UN",
  origem: "0",
  cstIcms: "00",
});

const nota = (chave: string, itens = [item(1)]): NotaValidada => ({
  chave,
  serie: 1,
  numero: 10,
  emissao: "2026-06-25T14:57:00-03:00",
  tipo: 1,
  emitente: { documento: "11222333000181", nome: "FORNECEDOR", uf: "MG" },
  destinatario: { documento: "44555666000199", nome: "CLIENTE", uf: "BA" },
  itens,
});

beforeEach(() => queryMock.mockReset());

describe("nfe.salvar()", () => {
  test("Grava notas e itens num único comando, idempotente pela chave", async () => {
    queryMock.mockResolvedValueOnce(resultado([{ novas: 1, itens: 2, atualizados: 1 }]));
    const a = "1".repeat(44);
    const b = "2".repeat(44);

    const r = await nfe.salvar(
      [nota(a, [item(1), item(2)]), nota(b, [{ ...item(1), cstIbsCbs: "000", cClassTrib: "000001" }])],
      "u1",
    );

    expect(r).toEqual({ novas: 1, existentes: 1, itens: 2, atualizados: 1 });
    expect(queryMock).toHaveBeenCalledTimes(1);
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toContain("ON CONFLICT (chave) DO NOTHING");
    expect(sql).toContain("WHERE i.chave IN (SELECT chave FROM novas)");
    expect(params[0]).toEqual([a, b]);
    expect(params[11]).toBe("u1");
    // itens achatados, cada um com a chave da sua nota
    expect(params[12]).toEqual([a, a, b]);
    expect(params[13]).toEqual([1, 2, 1]);
    expect(params[18]).toEqual(["02011000", "02011000", "02011000"]);
    // CST e cClassTrib do IBS/CBS: gravados nos itens novos e completados nos já gravados
    expect(params[25]).toEqual([null, null, "000"]);
    expect(params[26]).toEqual([null, null, "000001"]);
    expect(sql).toContain("t.cclasstrib IS NULL AND v.cclasstrib IS NOT NULL");
  });

  test("Chave repetida no mesmo envio conta uma vez", async () => {
    queryMock.mockResolvedValueOnce(resultado([{ novas: 1, itens: 1 }]));
    const a = "1".repeat(44);
    expect(await nfe.salvar([nota(a), nota(a)], "u1")).toEqual({
      novas: 1,
      existentes: 0,
      itens: 1,
    });
  });
});

describe("nfe.resumo()", () => {
  test("Totais da base", async () => {
    const data = new Date("2026-06-25T17:57:00Z");
    queryMock.mockResolvedValueOnce(
      resultado([
        {
          notas: 3,
          itens: 20,
          fornecedores: 2,
          clientes: 1,
          ncms: 8,
          primeira_emissao: data,
          ultima_emissao: data,
        },
      ]),
    );
    expect(await nfe.resumo()).toEqual({
      notas: 3,
      itens: 20,
      fornecedores: 2,
      clientes: 1,
      ncms: 8,
      primeiraEmissao: data,
      ultimaEmissao: data,
    });
  });
});

describe("nfe.itensAgrupados()", () => {
  test("Agrupa por fornecedor, código e NCM com a descrição mais recente", async () => {
    queryMock.mockResolvedValueOnce(
      resultado([
        {
          fornecedor_documento: "11222333000181",
          fornecedor_nome: "FORNECEDOR",
          codigo: "C1",
          ncm: "02011000",
          descricao: "PRODUTO",
          notas: 3,
          ultima_nota: 150,
          ultima_emissao: new Date("2026-06-25T17:57:00Z"),
        },
      ]),
    );
    expect(await nfe.itensAgrupados()).toEqual([
      {
        fornecedorDocumento: "11222333000181",
        fornecedorNome: "FORNECEDOR",
        codigo: "C1",
        ncm: "02011000",
        descricao: "PRODUTO",
        notas: 3,
        ultimaNota: 150,
        ultimaEmissao: "2026-06-25T17:57:00.000Z",
        cstIbsCbs: null,
        cClassTrib: null,
      },
    ]);
    expect(queryMock.mock.calls[0][0]).toContain("GROUP BY n.emitente_documento, i.codigo, i.ncm");
  });
});
