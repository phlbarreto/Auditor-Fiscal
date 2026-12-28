// Referência de NCM pelos fornecedores: casa o produto do cadastro do cliente
// com os itens das NF-e de entrada (nfe_itens) pela descrição (ou PRO_REF) e
// devolve o NCM que o fornecedor usa. Funções puras, usadas pelo servidor.
//
// Calibrado com dados reais (449 produtos × 106 produtos de 14 fornecedores):
// - descrição comparada por palavras com peso IDF (palavra rara pesa mais);
//   números e medidas ficam de fora, porque variações de embalagem (1 L × 5 L)
//   têm o mesmo NCM;
// - a MARCA restringe a busca: produto "… - HIDROAZUL" só é comparado com os
//   itens do fornecedor dessa marca. Sem isso, marcas diferentes do mesmo tipo
//   de produto geravam divergências falsas (podem ter classificação diferente);
// - só a confiança "alta" pode ser aceita em lote; "média" ainda erra o tipo
//   de produto às vezes (CLORO MULTIAÇÃO × ALGICIDA MULTIAÇÃO).

export type Confianca = "alta" | "media" | "baixa";

export const ROTULO_CONFIANCA: Record<Confianca, string> = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};

export const LIMIARES = {
  // abaixo disso não há referência
  minimo: 0.4,
  // produto com marca de um fornecedor conhecido
  alta: 0.75,
  media: 0.5,
  // produto sem marca reconhecida: no máximo média
  semMarcaMedia: 0.85,
  // candidatos a até essa distância do melhor contam como empate
  empate: 0.05,
  // peso dos pares de palavras ("MULTI ACAO" × "MULTIACAO")
  pesoPar: 0.3,
} as const;

// Item de fornecedor agrupado por (fornecedor, código, NCM)
export interface ItemFornecedor {
  fornecedorDocumento: string;
  fornecedorNome: string;
  codigo: string;
  descricao: string;
  ncm: string;
  notas: number;
  ultimaNota: number;
  ultimaEmissao: string;
  // CST e cClassTrib do IBS/CBS na nota mais recente que os informa
  cstIbsCbs?: string | null;
  cClassTrib?: string | null;
}

export interface ReferenciaFornecedor {
  ncm: string;
  confianca: Confianca;
  pontuacao: number;
  criterio: "referencia" | "descricao";
  fornecedorDocumento: string;
  fornecedorNome: string;
  codigo: string;
  descricao: string;
  // notas em que o fornecedor usou esse NCM para esse produto
  notas: number;
  ultimaNota: number;
  ultimaEmissao: string;
  cstIbsCbs: string | null;
  cClassTrib: string | null;
}

// Palavras sem valor para identificar o produto (embalagem, unidade)
const PARADAS = new Set(
  "DE DA DO DAS DOS COM PARA EM CX UN UND UNID FR BD SC PT FD BT GL CT KG LT ML GR PC PCT TB TR".split(" "),
);
// Palavras do nome do fornecedor que não são marca
const GENERICOS = new Set(
  ("LTDA ME EPP EIRELI SA IND INDUSTRIA INDUSTRIAL COMERCIO COMERCIAL COM BRASIL DO DE DA DOS " +
    "PRODUTOS PRODUTO QUIMICOS QUIMICA QUIMICO PROD COMPANHIA CIA KITS KIT PROTECAO PARA " +
    "ACESSORIOS PISCINAS PISCINA FIBRA VIDRO WATER CARE INNOVATIVE SOLUCAO SOLUCOES DISTRIBUIDORA " +
    "IMPORTACAO EXPORTACAO SERVICOS GRUPO TECNOLOGIA").split(" "),
);

export function palavras(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t.length >= 2 && /[A-Z]/.test(t) && !/^\d/.test(t) && !PARADAS.has(t));
}

const normalizarRef = (ref: string) => ref.trim().toUpperCase().replace(/\s+/g, "");

export interface IndiceFornecedores {
  itens: ItemFornecedor[];
  vetores: Array<Map<string, number>>;
  normas: number[];
  // palavra → itens que a contêm
  invertido: Map<string, number[]>;
  // fornecedor → palavras da marca
  marcas: Map<string, Set<string>>;
  todasMarcas: Set<string>;
  porCodigo: Map<string, number[]>;
  idf: (termo: string) => number;
}

// Marca de cada fornecedor: palavras do nome (menos as genéricas) e palavras
// presentes em ao menos 60% dos itens dele (mín. 3 itens) que nenhum outro
// fornecedor usa (ex.: HTH nos itens da Innovative Water Care)
function aprenderMarcas(itens: ItemFornecedor[]) {
  const porFornecedor = new Map<string, ItemFornecedor[]>();
  for (const i of itens) {
    const lista = porFornecedor.get(i.fornecedorDocumento) ?? [];
    lista.push(i);
    porFornecedor.set(i.fornecedorDocumento, lista);
  }
  const donos = new Map<string, Set<string>>();
  for (const i of itens) {
    for (const t of palavras(i.descricao)) {
      const d = donos.get(t) ?? new Set();
      d.add(i.fornecedorDocumento);
      donos.set(t, d);
    }
  }

  const marcas = new Map<string, Set<string>>();
  for (const [doc, lista] of porFornecedor) {
    const marca = new Set(
      palavras(lista[0].fornecedorNome).filter((t) => t.length >= 3 && !GENERICOS.has(t)),
    );
    if (lista.length >= 3) {
      const contagem = new Map<string, number>();
      for (const i of lista) {
        for (const t of new Set(palavras(i.descricao))) contagem.set(t, (contagem.get(t) ?? 0) + 1);
      }
      for (const [t, n] of contagem) {
        if (n / lista.length >= 0.6 && donos.get(t)?.size === 1) marca.add(t);
      }
    }
    marcas.set(doc, marca);
  }
  return marcas;
}

// `nomesClientes` entram só na contagem do IDF (palavra comum no cadastro
// também pesa menos)
export function montarIndice(itens: ItemFornecedor[], nomesClientes: string[] = []): IndiceFornecedores {
  const marcas = aprenderMarcas(itens);
  const todasMarcas = new Set([...marcas.values()].flatMap((m) => [...m]));

  const documentos = [...nomesClientes, ...itens.map((i) => i.descricao)].map((d) => new Set(termos(d)));
  const df = new Map<string, number>();
  for (const d of documentos) for (const t of d) df.set(t, (df.get(t) ?? 0) + 1);
  const total = documentos.length;
  const idf = (t: string) => Math.log((total + 1) / ((df.get(t) ?? 0) + 1)) + 1;

  const vetores = itens.map((i) => vetor(i.descricao, todasMarcas, idf));
  const invertido = new Map<string, number[]>();
  vetores.forEach((v, idx) => {
    for (const t of v.keys()) {
      const l = invertido.get(t) ?? [];
      l.push(idx);
      invertido.set(t, l);
    }
  });

  const porCodigo = new Map<string, number[]>();
  itens.forEach((i, idx) => {
    const c = normalizarRef(i.codigo);
    if (c.length < 4) return;
    const l = porCodigo.get(c) ?? [];
    l.push(idx);
    porCodigo.set(c, l);
  });

  return {
    itens,
    vetores,
    normas: vetores.map(norma),
    invertido,
    marcas,
    todasMarcas,
    porCodigo,
    idf,
  };
}

function termos(texto: string): string[] {
  const p = palavras(texto);
  return [...p, ...p.slice(1).map((t, i) => p[i] + t)];
}

// Palavras com peso IDF; pares de palavras vizinhas com peso menor. A marca
// fica de fora: ela restringe a busca, não deve inflar a semelhança
function vetor(texto: string, fora: Set<string>, idf: (t: string) => number) {
  const p = palavras(texto).filter((t) => !fora.has(t));
  const v = new Map<string, number>();
  for (const t of p) v.set(t, idf(t));
  for (let i = 1; i < p.length; i++) {
    const par = p[i - 1] + p[i];
    if (!v.has(par)) v.set(par, LIMIARES.pesoPar * idf(par));
  }
  return v;
}

function norma(v: Map<string, number>) {
  let s = 0;
  for (const x of v.values()) s += x * x;
  return Math.sqrt(s) || 1;
}

function referencia(
  item: ItemFornecedor,
  confianca: Confianca,
  pontuacao: number,
  criterio: ReferenciaFornecedor["criterio"],
): ReferenciaFornecedor {
  return {
    ncm: item.ncm,
    confianca,
    pontuacao: Math.round(pontuacao * 100) / 100,
    criterio,
    fornecedorDocumento: item.fornecedorDocumento,
    fornecedorNome: item.fornecedorNome,
    codigo: item.codigo,
    descricao: item.descricao,
    notas: item.notas,
    ultimaNota: item.ultimaNota,
    ultimaEmissao: item.ultimaEmissao,
    cstIbsCbs: item.cstIbsCbs ?? null,
    cClassTrib: item.cClassTrib ?? null,
  };
}

const rebaixar = (c: Confianca): Confianca => (c === "alta" ? "media" : "baixa");

// Mais notas confirmando o mesmo NCM desempatam
const ordem = (indice: IndiceFornecedores) => (a: { idx: number; s: number }, b: { idx: number; s: number }) =>
  b.s - a.s || indice.itens[b.idx].notas - indice.itens[a.idx].notas;

export function buscarReferencia(
  indice: IndiceFornecedores,
  produto: { nome: string; ref?: string | null },
): ReferenciaFornecedor | null {
  const v = vetor(produto.nome, indice.todasMarcas, indice.idf);
  const n = norma(v);
  const semelhanca = (idx: number) => {
    let s = 0;
    for (const [t, w] of v) {
      const x = indice.vetores[idx].get(t);
      if (x) s += w * x;
    }
    return s / (n * indice.normas[idx]);
  };

  // 1. PRO_REF igual ao código do produto no fornecedor
  const ref = produto.ref ? normalizarRef(produto.ref) : "";
  if (ref.length >= 4) {
    const achados = (indice.porCodigo.get(ref) ?? []).map((idx) => ({ idx, s: semelhanca(idx) }));
    if (achados.length) {
      achados.sort(ordem(indice));
      const [melhor] = achados;
      const ncms = new Set(achados.map((a) => indice.itens[a.idx].ncm));
      // código igual e descrição parecida: mesmo produto
      let conf: Confianca = melhor.s >= 0.3 ? "alta" : "media";
      if (ncms.size > 1) conf = rebaixar(conf);
      return referencia(indice.itens[melhor.idx], conf, melhor.s, "referencia");
    }
  }

  // 2. Descrição: candidatos são os itens que têm alguma palavra em comum
  const nomes = new Set(palavras(produto.nome));
  const fornecedoresDaMarca = new Set(
    [...indice.marcas].filter(([, m]) => [...m].some((t) => nomes.has(t))).map(([doc]) => doc),
  );
  const candidatos = new Set<number>();
  for (const t of v.keys()) for (const idx of indice.invertido.get(t) ?? []) candidatos.add(idx);

  const pontuar = (filtro: (i: ItemFornecedor) => boolean) =>
    [...candidatos]
      .filter((idx) => filtro(indice.itens[idx]))
      .map((idx) => ({ idx, s: semelhanca(idx) }))
      .filter((c) => c.s >= LIMIARES.minimo)
      .sort(ordem(indice));

  let comMarca = fornecedoresDaMarca.size > 0;
  let lista = comMarca ? pontuar((i) => fornecedoresDaMarca.has(i.fornecedorDocumento)) : [];
  // Marca conhecida sem item parecido: procura em todos, sem o benefício da marca
  if (!lista.length) {
    comMarca = false;
    lista = pontuar(() => true);
  }
  if (!lista.length) return null;

  const [melhor] = lista;
  let conf: Confianca = comMarca
    ? melhor.s >= LIMIARES.alta
      ? "alta"
      : melhor.s >= LIMIARES.media
        ? "media"
        : "baixa"
    : melhor.s >= LIMIARES.semMarcaMedia
      ? "media"
      : "baixa";

  // Empate entre itens com NCMs diferentes: menos confiança
  const empatados = lista.filter((c) => c.s >= melhor.s - LIMIARES.empate);
  if (new Set(empatados.map((c) => indice.itens[c.idx].ncm)).size > 1) conf = rebaixar(conf);

  return referencia(indice.itens[melhor.idx], conf, melhor.s, "descricao");
}
