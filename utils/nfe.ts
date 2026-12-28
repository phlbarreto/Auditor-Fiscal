// Leitura de XMLs de NF-e (modelo 55) para a base de produtos de fornecedores.
// Funções puras: rodam no navegador (/importar-xml) e, no futuro, no servidor
// (download automático pela SEFAZ).
//
// Todos os valores são lidos como TEXTO: ler como número apaga o zero à
// esquerda do NCM (02011000 → 2011000), do código do produto e do EAN.

import { XMLParser, XMLValidator } from "fast-xml-parser";

export interface ItemNfe {
  nItem: number;
  codigo: string;
  gtin: string | null;
  gtinTrib: string | null;
  descricao: string;
  ncm: string;
  cest: string | null;
  extipi: string | null;
  cfop: string;
  unidade: string | null;
  origem: string | null;
  // CST (regime normal, 2 dígitos) ou CSOSN (Simples, 3 dígitos)
  cstIcms: string | null;
  // Reforma tributária (grupo IBSCBS): CST e classificação tributária
  cstIbsCbs: string | null;
  cClassTrib: string | null;
}

export interface ParticipanteNfe {
  documento: string | null;
  nome: string | null;
  uf: string | null;
}

export interface NotaNfe {
  chave: string;
  serie: number;
  numero: number;
  emissao: string;
  // tpNF: 0 entrada, 1 saída (do ponto de vista do emitente)
  tipo: 0 | 1;
  emitente: ParticipanteNfe & { documento: string; nome: string };
  destinatario: ParticipanteNfe;
  itens: ItemNfe[];
}

export type LeituraNfe =
  | { ok: true; nota: NotaNfe }
  | { ok: false; motivo: string };

export const MOTIVOS = {
  xmlInvalido: "XML inválido",
  evento: "Evento da NF-e (cancelamento, ciência, carta de correção...), não é nota",
  naoNfe: "Não é um XML de NF-e",
  semProtocolo: "NF-e sem protocolo de autorização (XML não processado pela SEFAZ)",
  homologacao: "NF-e emitida em homologação (sem valor fiscal)",
  semItens: "NF-e sem itens",
  chaveInvalida: "Chave de acesso inválida",
} as const;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  parseAttributeValue: false,
  removeNSPrefix: true,
  trimValues: true,
  ignoreDeclaration: true,
  ignorePiTags: true,
  isArray: (nome) => nome === "det",
});

const texto = (v: unknown): string | null => {
  if (v === undefined || v === null) return null;
  const s = String(typeof v === "object" ? ((v as any)["#text"] ?? "") : v).trim();
  return s || null;
};
const digitos = (v: unknown) => (texto(v) ?? "").replace(/\D/g, "");

// "SEM GTIN" e vazio viram null; só dígitos
const gtin = (v: unknown) => {
  const d = digitos(v);
  return d ? d : null;
};

// O grupo do ICMS varia (ICMS00, ICMS10, ICMSSN102...): pega o primeiro
function icms(imposto: any): { origem: string | null; cst: string | null } {
  const grupo = imposto?.ICMS;
  if (!grupo || typeof grupo !== "object") return { origem: null, cst: null };
  const dados = Object.values(grupo)[0] as any;
  return {
    origem: texto(dados?.orig),
    cst: texto(dados?.CST) ?? texto(dados?.CSOSN),
  };
}

// Grupo IBSCBS (obrigatório no regime normal desde 08/2026): CST e cClassTrib
function ibsCbs(imposto: any): { cst: string | null; cClassTrib: string | null } {
  const grupo = imposto?.IBSCBS;
  const cst = digitos(grupo?.CST);
  const cClassTrib = digitos(grupo?.cClassTrib);
  return {
    cst: cst.length === 3 ? cst : null,
    cClassTrib: cClassTrib.length === 6 ? cClassTrib : null,
  };
}

function participante(no: any): ParticipanteNfe {
  const endereco = no?.enderEmit ?? no?.enderDest;
  return {
    documento: digitos(no?.CNPJ ?? no?.CPF) || texto(no?.idEstrangeiro),
    nome: texto(no?.xNome),
    uf: texto(endereco?.UF),
  };
}

export function lerNfe(conteudo: string): LeituraNfe {
  if (XMLValidator.validate(conteudo) !== true) {
    return { ok: false, motivo: MOTIVOS.xmlInvalido };
  }

  let xml: any;
  try {
    xml = parser.parse(conteudo);
  } catch {
    return { ok: false, motivo: MOTIVOS.xmlInvalido };
  }

  if (xml.procEventoNFe || xml.evento || xml.envEvento || xml.retEnvEvento) {
    return { ok: false, motivo: MOTIVOS.evento };
  }
  if (!xml.nfeProc) {
    return { ok: false, motivo: xml.NFe ? MOTIVOS.semProtocolo : MOTIVOS.naoNfe };
  }

  const inf = xml.nfeProc.NFe?.infNFe;
  const prot = xml.nfeProc.protNFe?.infProt;
  if (!inf?.ide) return { ok: false, motivo: MOTIVOS.naoNfe };
  if (!prot) return { ok: false, motivo: MOTIVOS.semProtocolo };

  const modelo = texto(inf.ide.mod);
  if (modelo !== "55") {
    return { ok: false, motivo: `Modelo ${modelo ?? "?"}: só NF-e modelo 55` };
  }

  // 100 autorizada; 150 autorizada fora de prazo
  const cStat = texto(prot.cStat);
  if (cStat !== "100" && cStat !== "150") {
    return {
      ok: false,
      motivo: `NF-e não autorizada (cStat ${cStat ?? "?"}: ${texto(prot.xMotivo) ?? "sem motivo"})`,
    };
  }
  if (texto(inf.ide.tpAmb) === "2") return { ok: false, motivo: MOTIVOS.homologacao };

  const chave = digitos(prot.chNFe) || digitos(inf["@_Id"]);
  if (chave.length !== 44) return { ok: false, motivo: MOTIVOS.chaveInvalida };

  const det: any[] = inf.det ?? [];
  if (!det.length) return { ok: false, motivo: MOTIVOS.semItens };

  const emitente = participante(inf.emit);
  if (!emitente.documento || !emitente.nome) return { ok: false, motivo: MOTIVOS.naoNfe };

  const itens: ItemNfe[] = det.map((d, i) => {
    const prod = d.prod ?? {};
    const { origem, cst } = icms(d.imposto);
    const reforma = ibsCbs(d.imposto);
    return {
      nItem: Number(texto(d["@_nItem"])) || i + 1,
      codigo: texto(prod.cProd) ?? "",
      gtin: gtin(prod.cEAN),
      gtinTrib: gtin(prod.cEANTrib),
      descricao: texto(prod.xProd) ?? "",
      ncm: digitos(prod.NCM),
      cest: digitos(prod.CEST) || null,
      extipi: texto(prod.EXTIPI),
      cfop: digitos(prod.CFOP),
      unidade: texto(prod.uCom),
      origem,
      cstIcms: cst,
      cstIbsCbs: reforma.cst,
      cClassTrib: reforma.cClassTrib,
    };
  });

  return {
    ok: true,
    nota: {
      chave,
      serie: Number(texto(inf.ide.serie)) || 0,
      numero: Number(texto(inf.ide.nNF)) || 0,
      // dhEmi (NF-e 3.10+) ou dEmi (versões antigas)
      emissao: texto(inf.ide.dhEmi) ?? texto(inf.ide.dEmi) ?? "",
      tipo: texto(inf.ide.tpNF) === "0" ? 0 : 1,
      emitente: emitente as NotaNfe["emitente"],
      destinatario: participante(inf.dest),
      itens,
    },
  };
}

// ─── Lote: CNPJ do cliente e separação das notas ───────────────────────────

export interface Destinatario {
  documento: string;
  nome: string | null;
  notas: number;
}

// Destinatários do lote, do mais frequente para o menos: o primeiro é o
// candidato natural a CNPJ do cliente
export function listarDestinatarios(notas: NotaNfe[]): Destinatario[] {
  const mapa = new Map<string, Destinatario>();
  for (const n of notas) {
    const doc = n.destinatario.documento;
    if (!doc) continue;
    const atual = mapa.get(doc) ?? { documento: doc, nome: n.destinatario.nome, notas: 0 };
    atual.notas++;
    mapa.set(doc, atual);
  }
  return [...mapa.values()].sort(
    (a, b) => b.notas - a.notas || a.documento.localeCompare(b.documento),
  );
}

export const DESCARTE = {
  emitidaPeloCliente: "Emitida pelo próprio cliente (o NCM dela vem do cadastro que está sendo auditado)",
  outroDestinatario: "Destinada a outro CNPJ",
} as const;

// Só as notas de entrada do cliente entram na base de fornecedores. As que ele
// mesmo emitiu repetiriam o NCM do cadastro que está sendo auditado
export function separarDoCliente(notas: NotaNfe[], cnpjCliente: string) {
  const entradas: NotaNfe[] = [];
  const descartadas: Array<{ nota: NotaNfe; motivo: string }> = [];
  for (const nota of notas) {
    if (nota.emitente.documento === cnpjCliente) {
      descartadas.push({ nota, motivo: DESCARTE.emitidaPeloCliente });
    } else if (nota.destinatario.documento !== cnpjCliente) {
      descartadas.push({ nota, motivo: DESCARTE.outroDestinatario });
    } else {
      entradas.push(nota);
    }
  }
  return { entradas, descartadas };
}

export function formatarDocumento(doc: string | null | undefined): string {
  if (!doc) return "";
  if (/^\d{14}$/.test(doc)) {
    return doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  }
  if (/^\d{11}$/.test(doc)) {
    return doc.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  }
  return doc;
}

// ─── Planilha dos itens ─────────────────────────────────────────────────────

type Celula = { value: string | number; fontWeight?: "bold" } | null;
const celula = (value: string | number | null | undefined): Celula =>
  value === null || value === undefined || value === "" ? null : { value };

export const COLUNAS_ITENS = [
  "Fornecedor (CNPJ)",
  "Fornecedor",
  "Nota",
  "Emissão",
  "Código no fornecedor",
  "EAN",
  "Descrição",
  "NCM",
  "CEST",
  "CFOP",
  "Unidade",
  "Origem",
  "CST/CSOSN",
  "CST IBS/CBS",
  "cClassTrib",
] as const;

// NCM, EAN e códigos sempre em texto, para não perder zeros à esquerda
export function montarPlanilhaItens(notas: NotaNfe[]): Celula[][] {
  return [
    COLUNAS_ITENS.map((t) => ({ value: t, fontWeight: "bold" as const })),
    ...notas.flatMap((n) =>
      n.itens.map((i) => [
        celula(formatarDocumento(n.emitente.documento)),
        celula(n.emitente.nome),
        celula(`${n.numero}/${n.serie}`),
        celula(n.emissao.slice(0, 10)),
        celula(i.codigo),
        celula(i.gtin),
        celula(i.descricao),
        celula(i.ncm),
        celula(i.cest),
        celula(i.cfop),
        celula(i.unidade),
        celula(i.origem),
        celula(i.cstIcms),
        celula(i.cstIbsCbs),
        celula(i.cClassTrib),
      ]),
    ),
  ];
}
