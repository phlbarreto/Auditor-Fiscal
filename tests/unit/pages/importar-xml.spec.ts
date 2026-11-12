import { mountSuspended, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import ImportarXml from "~/pages/importar-xml.vue";

const FORNECEDOR = "11222333000181";
const CLIENTE = "44555666000199";

const xml = (n: number, emit = FORNECEDOR, ncm = "02011000") => {
  const chave = `3126061122233300018155003${String(n).padStart(19, "0")}`;
  return `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe${chave}">
    <ide><mod>55</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>2026-06-25T14:57:00-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb></ide>
    <emit><CNPJ>${emit}</CNPJ><xNome>FORNECEDOR ${emit.slice(0, 2)}</xNome></emit>
    <dest><CNPJ>${CLIENTE}</CNPJ><xNome>CLIENTE TESTE</xNome></dest>
    <det nItem="1"><prod><cProd>A${n}</cProd><cEAN>SEM GTIN</cEAN><xProd>PRODUTO ${n}</xProd>
      <NCM>${ncm}</NCM><CFOP>6102</CFOP><uCom>UN</uCom></prod></det>
  </infNFe></NFe><protNFe><infProt><chNFe>${chave}</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>`;
};

const arquivo = (nome: string, conteudo: string) =>
  new File([conteudo], nome, { type: "text/xml" });

registerEndpoint("/api/v1/nfe/resumo", () => ({
  notas: 7,
  itens: 40,
  fornecedores: 3,
  clientes: 1,
  ncms: 12,
  primeiraEmissao: "2026-05-01T12:00:00Z",
  ultimaEmissao: "2026-06-25T12:00:00Z",
}));
registerEndpoint("/api/v1/ncm/validar", {
  method: "POST",
  handler: () => ({
    versao: { vigencia: "Vigente", ato: "Res" },
    resultados: [
      { situacao: "valido", ncm: "02011000" },
      { situacao: "invalido", ncm: null },
    ],
  }),
});

async function selecionar(pagina: Awaited<ReturnType<typeof mountSuspended>>, files: File[]) {
  const input = pagina.find("input[type=file]");
  Object.defineProperty(input.element, "files", { value: files, configurable: true });
  await input.trigger("change");
  // leitura dos arquivos + conferência dos NCMs
  for (let i = 0; i < 5; i++) {
    await flushPromises();
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("Importar XML (/importar-xml)", () => {
  test("Mostra o que já está na base", async () => {
    const pagina = await mountSuspended(ImportarXml);
    await flushPromises();
    expect(pagina.text()).toContain("Na base: 7 notas, 40 itens, 3 fornecedores, 12 NCMs distintos");
  });

  test("Lê os XMLs, detecta o cliente, descarta o que não entra e aponta NCM fora da tabela", async () => {
    const pagina = await mountSuspended(ImportarXml);
    await selecionar(pagina, [
      arquivo("1.xml", xml(1)),
      arquivo("1-copia.xml", xml(1)),
      arquivo("2.xml", xml(2, "99888777000166", "9506900")),
      arquivo("evento.xml", "<procEventoNFe><evento/></procEventoNFe>"),
      // nota emitida pelo próprio cliente (para ele mesmo, só para o teste)
      arquivo("3.xml", xml(3, CLIENTE)),
    ]);

    const texto = pagina.text();
    expect(texto).toContain("Arquivos: 5");
    expect(texto).toContain("NF-e válidas: 3");
    expect(texto).toContain("Entradas do cliente: 2");
    expect(texto).toContain("Fornecedores: 2");
    expect(texto).toContain("Repetidas no lote: 1");
    expect(texto).toContain("Ignorados: 1");
    expect(texto).toContain("44.555.666/0001-99 — CLIENTE TESTE (3 notas)");
    expect(texto).toContain("2 arquivo(s) ou nota(s) fora da importação");
    expect(texto).toContain("PRODUTO 1");
    expect(texto).toContain("fora da tabela");
    expect(texto).toContain("Salvar 2 notas no banco");
  });
});
