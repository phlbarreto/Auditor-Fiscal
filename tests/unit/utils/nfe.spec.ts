// @vitest-environment node

import {
  COLUNAS_ITENS,
  DESCARTE,
  MOTIVOS,
  formatarDocumento,
  lerNfe,
  listarDestinatarios,
  montarPlanilhaItens,
  separarDoCliente,
  type NotaNfe,
} from "~/utils/nfe";

// XMLs sintéticos (sem dados de clientes)
const FORNECEDOR = "11222333000181";
const CLIENTE = "44555666000199";
const chave = (n = 1) => `3126061122233300018155003${String(n).padStart(19, "0")}`;

const det = (n: number, extra = "", icms = "<ICMS00><orig>0</orig><CST>00</CST></ICMS00>") => `
  <det nItem="${n}">
    <prod>
      <cProd>00${n}7</cProd><cEAN>789000000000${n}</cEAN>
      <xProd>PRODUTO ${n}</xProd><NCM>02011000</NCM>${extra}
      <CFOP>6102</CFOP><uCom>UN</uCom><cEANTrib>SEM GTIN</cEANTrib>
    </prod>
    <imposto><ICMS>${icms}</ICMS></imposto>
  </det>`;

function nfe({
  itens = det(1),
  mod = "55",
  tpAmb = "1",
  cStat = "100",
  semProt = false,
  dest = `<dest><CNPJ>${CLIENTE}</CNPJ><xNome>CLIENTE TESTE</xNome><enderDest><UF>BA</UF></enderDest></dest>`,
  emit = FORNECEDOR,
  n = 1,
} = {}) {
  const NFe = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe">
    <infNFe versao="4.00" Id="NFe${chave(n)}">
      <ide><mod>${mod}</mod><serie>3</serie><nNF>${n}</nNF>
        <dhEmi>2026-06-25T14:57:00-03:00</dhEmi><tpNF>1</tpNF><tpAmb>${tpAmb}</tpAmb></ide>
      <emit><CNPJ>${emit}</CNPJ><xNome>FORNECEDOR TESTE</xNome><enderEmit><UF>MG</UF></enderEmit></emit>
      ${dest}
      ${itens}
    </infNFe>
  </NFe>`;
  if (semProt) return `<?xml version="1.0" encoding="UTF-8"?>${NFe}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
  <nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">${NFe}
    <protNFe versao="4.00"><infProt><chNFe>${chave(n)}</chNFe><cStat>${cStat}</cStat>
      <xMotivo>Motivo</xMotivo></infProt></protNFe>
  </nfeProc>`;
}

const ler = (xml: string) => {
  const r = lerNfe(xml);
  if (!r.ok) throw new Error(r.motivo);
  return r.nota;
};

describe("lerNfe()", () => {
  test("Lê a nota e o item como texto, sem perder zeros à esquerda", () => {
    const nota = ler(nfe());
    expect(nota).toMatchObject({
      chave: chave(1),
      serie: 3,
      numero: 1,
      emissao: "2026-06-25T14:57:00-03:00",
      tipo: 1,
      emitente: { documento: FORNECEDOR, nome: "FORNECEDOR TESTE", uf: "MG" },
      destinatario: { documento: CLIENTE, nome: "CLIENTE TESTE", uf: "BA" },
    });
    expect(nota.itens).toEqual([
      {
        nItem: 1,
        codigo: "0017",
        gtin: "7890000000001",
        gtinTrib: null,
        descricao: "PRODUTO 1",
        ncm: "02011000",
        cest: null,
        extipi: null,
        cfop: "6102",
        unidade: "UN",
        origem: "0",
        cstIcms: "00",
        cstIbsCbs: null,
        cClassTrib: null,
      },
    ]);
  });

  test("Grupo IBSCBS da reforma tributária: CST e cClassTrib", () => {
    const ibscbs = "<IBSCBS><CST>200</CST><cClassTrib>200035</cClassTrib></IBSCBS>";
    const nota = ler(nfe({ itens: det(1).replace("</imposto>", `${ibscbs}</imposto>`) }));
    expect(nota.itens[0]).toMatchObject({ cstIbsCbs: "200", cClassTrib: "200035" });
  });

  test("Vários itens, CEST e CSOSN do Simples", () => {
    const nota = ler(
      nfe({
        itens:
          det(1) +
          det(2, "<CEST>1100700</CEST>", "<ICMSSN500><orig>2</orig><CSOSN>500</CSOSN></ICMSSN500>"),
      }),
    );
    expect(nota.itens).toHaveLength(2);
    expect(nota.itens[1]).toMatchObject({ nItem: 2, cest: "1100700", origem: "2", cstIcms: "500" });
  });

  test("Destinatário com CPF e nota sem destinatário", () => {
    const comCpf = ler(nfe({ dest: "<dest><CPF>12345678901</CPF><xNome>PESSOA</xNome></dest>" }));
    expect(comCpf.destinatario.documento).toBe("12345678901");
    expect(ler(nfe({ dest: "" })).destinatario).toEqual({ documento: null, nome: null, uf: null });
  });

  test.each([
    ["XML malformado", "<nfeProc><NFe></nfeProc>", MOTIVOS.xmlInvalido],
    ["texto qualquer", "não é xml", MOTIVOS.xmlInvalido],
    ["evento", `<procEventoNFe><evento/></procEventoNFe>`, MOTIVOS.evento],
    ["outro XML", `<cte><x>1</x></cte>`, MOTIVOS.naoNfe],
    ["NF-e sem protocolo", nfe({ semProt: true }), MOTIVOS.semProtocolo],
    ["homologação", nfe({ tpAmb: "2" }), MOTIVOS.homologacao],
    ["sem itens", nfe({ itens: "" }), MOTIVOS.semItens],
  ])("Ignora %s", (_, xml, motivo) => {
    expect(lerNfe(xml)).toEqual({ ok: false, motivo });
  });

  test("Ignora NFC-e e nota não autorizada informando o motivo", () => {
    expect(lerNfe(nfe({ mod: "65" }))).toEqual({ ok: false, motivo: "Modelo 65: só NF-e modelo 55" });
    expect(lerNfe(nfe({ cStat: "302" }))).toEqual({
      ok: false,
      motivo: "NF-e não autorizada (cStat 302: Motivo)",
    });
  });

  test("Aceita NF-e autorizada fora de prazo (cStat 150)", () => {
    expect(lerNfe(nfe({ cStat: "150" })).ok).toBe(true);
  });
});

describe("Separação pelo CNPJ do cliente", () => {
  const notas: NotaNfe[] = [
    ler(nfe({ n: 1 })),
    ler(nfe({ n: 2 })),
    // nota de saída do próprio cliente
    ler(nfe({ n: 3, emit: CLIENTE, dest: `<dest><CNPJ>99888777000166</CNPJ><xNome>OUTRO</xNome></dest>` })),
    // de outro cliente
    ler(nfe({ n: 4, dest: `<dest><CNPJ>99888777000166</CNPJ><xNome>OUTRO</xNome></dest>` })),
  ];

  test("Lista os destinatários do mais frequente para o menos", () => {
    expect(listarDestinatarios([...notas, ler(nfe({ n: 5 }))])).toEqual([
      { documento: CLIENTE, nome: "CLIENTE TESTE", notas: 3 },
      { documento: "99888777000166", nome: "OUTRO", notas: 2 },
    ]);
  });

  test("Só as notas destinadas ao cliente e não emitidas por ele entram", () => {
    const { entradas, descartadas } = separarDoCliente(notas, CLIENTE);
    expect(entradas.map((n) => n.numero)).toEqual([1, 2]);
    expect(descartadas.map((d) => [d.nota.numero, d.motivo])).toEqual([
      [3, DESCARTE.emitidaPeloCliente],
      [4, DESCARTE.outroDestinatario],
    ]);
  });
});

describe("Utilitários", () => {
  test("formatarDocumento()", () => {
    expect(formatarDocumento(FORNECEDOR)).toBe("11.222.333/0001-81");
    expect(formatarDocumento("12345678901")).toBe("123.456.789-01");
    expect(formatarDocumento(null)).toBe("");
  });

  test("Planilha dos itens: cabeçalho e NCM/código em texto", () => {
    const linhas = montarPlanilhaItens([ler(nfe())]);
    expect(linhas[0].map((c) => c?.value)).toEqual([...COLUNAS_ITENS]);
    expect(linhas[1].map((c) => c?.value ?? null)).toEqual([
      "11.222.333/0001-81",
      "FORNECEDOR TESTE",
      "1/3",
      "2026-06-25",
      "0017",
      "7890000000001",
      "PRODUTO 1",
      "02011000",
      null,
      "6102",
      "UN",
      "0",
      "00",
      null,
      null,
    ]);
  });
});
