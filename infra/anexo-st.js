// Leitura do Anexo 1 do RICMS/BA (mercadorias sujeitas à substituição ou
// antecipação tributária), publicado pela SEFAZ-BA só em PDF. JS puro: usado
// pelo script de importação (node) e testado no vitest.
//
// O PDF tem camada de texto. A leitura usa a POSIÇÃO de cada trecho, porque o
// texto corrido embaralha as linhas: item, CEST e NCM ficam centralizados na
// vertical da célula, e a descrição e as MVAs ocupam várias linhas. Por isso:
//   - âncoras: o número do item (coluna ITEM). Notas e "Redação anterior"
//     (texto na margem esquerda) e itens entre aspas também são âncoras, mas
//     o que cair nelas é descartado;
//   - nas demais colunas, as linhas próximas formam blocos, e cada bloco vai
//     para a âncora mais próxima do seu centro;
//   - a numeração do anexo só cresce: item repetido ou menor que o anterior é
//     uma tabela de redação anterior (ex.: o item 9 inteiro é repetido).
// O resultado passa por conferências (ver conferirAnexo) antes de ser gravado.

// Limites das colunas (x em pontos, página A4 deitada), medidos no PDF de
// 2026. Se o layout mudar, as conferências da importação acusam.
export const COLUNAS = {
  item: 95, // x < 95
  cest: 150, // 95 ≤ x < 150
  ncm: 240, // 150 ≤ x < 240 (só texto com formato de NCM)
  descricao: 445, // até 445
  acordos: 600,
  mvaAjustada: 700, // daqui em diante: MVA original
};

const RE_ITEM = /^\d+(\.\d+)+\.?$/;
const RE_ITEM_ENTRE_ASPAS = /^["“”]\s*\d+(\.\d+)*/;
// "2201.1 e", "3919, 3920 e", "1902.11." (o PDF às vezes deixa o ponto final)
const NCM_TXT = String.raw`(\d{4}(\.\d{1,2}){0,2}\.?|e|a)`;
const RE_NCM_TEXTO = new RegExp(`^${NCM_TXT}(\\s*[,;]?\\s*${NCM_TXT})*[,;]?$`);
const RE_CEST = /\d{2}\.\d{3}\.\d{2}/g;
// Distância vertical máxima entre linhas do mesmo bloco
const GAP_BLOCO = 15;

const limpar = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// "3.10" > "3.9"; "3.3.1" > "3.3"
export function compararItens(a, b) {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? -1) - (y[i] ?? -1);
    if (d) return d;
  }
  return 0;
}

// "2201.1 e 2201.9" → ["22011", "22019"]; "3919, 3920 e 3921" → 3 códigos
export function codigosNcm(texto) {
  return limpar(texto)
    .split(/[,;\s]+/)
    .filter((p) => p && p !== "e" && p !== "a")
    .map((p) => p.replace(/\D/g, ""))
    .filter((c) => c.length >= 4 && c.length <= 8);
}

function colunaDe(t) {
  if (t.x < COLUNAS.item) return "item";
  if (t.x < COLUNAS.cest) return "cest";
  if (t.x < COLUNAS.ncm && RE_NCM_TEXTO.test(limpar(t.s))) return "ncm";
  if (t.x < COLUNAS.descricao) return "descricao";
  if (t.x < COLUNAS.acordos) return "acordos";
  if (t.x < COLUNAS.mvaAjustada) return "mvaAjustada";
  return "mvaOriginal";
}

const maisProxima = (ancoras, y) => {
  let melhor = null;
  for (const a of ancoras) {
    if (!melhor || Math.abs(a.y - y) < Math.abs(melhor.y - y)) melhor = a;
  }
  return melhor;
};

// Linhas próximas da mesma coluna formam um bloco (o conteúdo de uma
// célula). Células vizinhas com texto até a borda grudam num bloco só: se ele
// alcança mais de uma âncora, cada linha vai para a âncora mais próxima.
function blocos(trechos, ancoras) {
  const ordenados = [...trechos].sort((a, b) => a.y - b.y || a.x - b.x);
  const brutos = [];
  for (const t of ordenados) {
    const atual = brutos.at(-1);
    if (atual && t.y - atual.at(-1).y <= GAP_BLOCO) atual.push(t);
    else brutos.push([t]);
  }

  const out = [];
  for (const bloco of brutos) {
    const inicio = bloco[0].y;
    const fim = bloco.at(-1).y;
    const dentro = ancoras.filter((a) => a.y >= inicio - 3 && a.y <= fim + 3);
    if (dentro.length < 2) {
      out.push(bloco);
      continue;
    }
    const partes = new Map();
    for (const t of bloco) {
      const a = maisProxima(dentro, t.y);
      if (!partes.has(a)) partes.set(a, []);
      partes.get(a).push(t);
    }
    out.push(...partes.values());
  }

  return out.map((b) => ({
    inicio: b[0].y,
    fim: b.at(-1).y,
    centro: (b[0].y + b.at(-1).y) / 2,
    texto: limpar(
      b
        .sort((a, c) => a.y - c.y || a.x - c.x)
        .map((t) => t.s)
        .join(" "),
    ),
  }));
}

// Texto entre aspas dentro de uma célula é redação anterior
const semRedacaoAnterior = (texto) =>
  limpar(String(texto ?? "").replace(/["“][^"”]*["”]/g, " "));

// "origem o Estado de São Paulo; CERVEJAS, CHOPE, ÁGUA E OUTRAS BEBIDAS:" →
// a maior sequência de palavras em maiúsculas
export function tituloDoSegmento(texto) {
  let melhor = [];
  let atual = [];
  for (const palavra of limpar(texto).split(" ")) {
    const maiuscula = /\p{Lu}/u.test(palavra) && palavra === palavra.toUpperCase();
    if (maiuscula) atual.push(palavra);
    else atual = [];
    if (atual.length > melhor.length) melhor = [...atual];
  }
  return melhor.join(" ").replace(/[:;,]$/, "") || null;
}

// Cabeçalho da 1ª página: "REDAÇÃO VIGENTE ANO 2026, A PARTIR DE 01/01/2026"
// e a lista "Nota: Modificações promovidas pelos: ..." até o cabeçalho da tabela
function lerCabecalho(trechos) {
  const pagina1 = trechos
    .filter((t) => t.p === 1)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const linhas = [];
  for (const t of pagina1) {
    const ultima = linhas.at(-1);
    if (ultima && Math.abs(ultima.y - t.y) < 2) ultima.texto += " " + t.s;
    else linhas.push({ y: t.y, texto: t.s });
  }
  const textos = linhas.map((l) => limpar(l.texto.replace(/\s+([.,;:])/g, "$1")));
  const vigencia = textos.find((t) => /^REDAÇÃO VIGENTE/i.test(t)) ?? "";
  const inicio = textos.findIndex((t) => /Modificações promovidas/i.test(t));
  const fim = textos.findIndex((t) => /ITEM\b|MVA ajustada|Acordo Interestadual/.test(t));
  const ato =
    inicio >= 0
      ? textos
          .slice(inicio, fim > inicio ? fim : undefined)
          .join(" ")
          .replace(/^Nota:\s*/i, "")
      : "";
  return { vigencia, ato: limpar(ato) };
}

// trechos: [{ p: página, x, y: distância do topo, s: texto }]
export function lerAnexo(trechos) {
  const { vigencia, ato } = lerCabecalho(trechos);

  // Começa no cabeçalho da tabela (ITEM | CEST | NCM/SH ...)
  const cabecalho = trechos.find((t) => limpar(t.s) === "ITEM" && t.x < COLUNAS.item);
  if (!cabecalho) throw new Error("Cabeçalho da tabela (ITEM, CEST, NCM/SH) não encontrado");
  const naTabela = (t) =>
    t.p > cabecalho.p || (t.p === cabecalho.p && t.y > cabecalho.y + 15);
  const corpo = trechos.filter((t) => naTabela(t) && limpar(t.s));

  const paginas = new Map();
  for (const t of corpo) {
    if (!paginas.has(t.p)) paginas.set(t.p, []);
    paginas.get(t.p).push(t);
  }

  const brutos = [];
  // Remissões a outros anexos ("Ver o Anexo II (CEST) do Conv. ICMS 142/18"):
  // itens sem NCM próprio, fora da comparação
  const remissoes = [
    ...new Set(
      corpo
        .map((t) => /Ver o Anexo [IVXL]+ \(CEST\) do Conv\. ICMS [\d/]+/.exec(limpar(t.s))?.[0])
        .filter(Boolean),
    ),
  ];
  let ultimaDaPaginaAnterior = null;
  for (const [p, doPagina] of [...paginas].sort((a, b) => a[0] - b[0])) {
    const ancoras = [];
    for (const t of doPagina.filter((t) => colunaDe(t) === "item")) {
      const s = limpar(t.s);
      if (RE_ITEM.test(s)) ancoras.push({ y: t.y, item: s.replace(/\.$/, "") });
      // nota, redação anterior, item entre aspas, rodapé: descartar
      else ancoras.push({ y: t.y, item: null, entreAspas: RE_ITEM_ENTRE_ASPAS.test(s) });
    }
    // Rodapé com o nome do arquivo também é âncora de descarte
    for (const t of doPagina) {
      if (/^decreto_\d{4}_/.test(limpar(t.s))) ancoras.push({ y: t.y, item: null });
    }
    if (!ancoras.some((a) => a.item)) continue;
    ancoras.sort((a, b) => a.y - b.y);

    const linhas = new Map(
      ancoras.filter((a) => a.item).map((a) => [a, { item: a.item, pagina: p }]),
    );
    // Linha da tabela que começou na página anterior: a 1ª âncora da página
    // recebe mais de um bloco numa coluna, e o de cima termina antes dela
    const primeira = ancoras[0].item ? ancoras[0] : null;
    const porColuna = {};
    for (const t of doPagina) {
      const c = colunaDe(t);
      if (c === "item" || /^decreto_\d{4}_/.test(limpar(t.s))) continue;
      (porColuna[c] ??= []).push(t);
    }
    for (const [coluna, trechosDaColuna] of Object.entries(porColuna)) {
      const atribuidos = blocos(trechosDaColuna, ancoras).map((bloco) => ({
        bloco,
        ancora: maisProxima(ancoras, bloco.centro),
      }));
      if (primeira && ultimaDaPaginaAnterior) {
        const daPrimeira = atribuidos.filter((x) => x.ancora === primeira);
        if (daPrimeira.length > 1 && daPrimeira[0].bloco.fim < primeira.y - 5) {
          daPrimeira[0].ancora = null;
          const anterior = ultimaDaPaginaAnterior;
          anterior[coluna] = anterior[coluna]
            ? `${anterior[coluna]} ${daPrimeira[0].bloco.texto}`
            : daPrimeira[0].bloco.texto;
        }
      }
      for (const { bloco, ancora } of atribuidos) {
        const linha = ancora && linhas.get(ancora);
        if (!linha) continue;
        linha[coluna] = linha[coluna] ? `${linha[coluna]} ${bloco.texto}` : bloco.texto;
      }
    }
    const daPagina = [...linhas.values()].sort((a, b) => compararItens(a.item, b.item));
    brutos.push(...daPagina);
    ultimaDaPaginaAnterior = daPagina.at(-1) ?? ultimaDaPaginaAnterior;
  }

  // Redação anterior repetida: a numeração só cresce
  const itens = [];
  const descartados = [];
  let segmento = null;
  for (const b of brutos) {
    if (itens.length && compararItens(b.item, itens.at(-1).item) <= 0) {
      descartados.push(b.item);
      continue;
    }
    const ncmTexto = limpar(b.ncm);
    // Na descrição as aspas são de nome (“Starter”, “pré-mix”): não remove
    const descricao = limpar(b.descricao);
    const titulo = /^\d+\.0$/.test(b.item) && !ncmTexto;
    if (titulo) segmento = tituloDoSegmento(descricao);
    itens.push({
      item: b.item,
      pagina: b.pagina,
      segmento: titulo ? null : segmento,
      titulo,
      // "Revogado" às vezes fica na coluna CEST
      revogado: /^revogad[oa]/i.test(descricao || limpar(b.cest)),
      cest: /^\d{2}\.\d{3}\.\d{2}/.test(limpar(b.cest)) ? limpar(b.cest) : null,
      ncmTexto: ncmTexto || null,
      ncms: [...new Set(codigosNcm(ncmTexto))],
      descricao: (titulo ? segmento : descricao) || null,
      acordos: semRedacaoAnterior(b.acordos) || null,
      mvaAjustada: semRedacaoAnterior(b.mvaAjustada) || null,
      mvaOriginal: semRedacaoAnterior(b.mvaOriginal) || null,
    });
  }

  return { vigencia, ato, itens, descartados, remissoes };
}

// Restrição do item: o anexo lista o NCM, mas a descrição do item pode ser
// mais estreita que o código ("Abraçadeiras" no 7326, que é "Outras obras de
// ferro ou aço"; "Tubos de plásticos, para uso na construção" no 3917). Nesses
// casos um produto com o NCM pode estar fora da ST, e quem decide é o usuário.
//
// Critério: palavras da descrição do item que não aparecem no texto oficial
// do NCM (o caminho do código e de todos os códigos abaixo dele). Embalagem,
// capacidade e as exceções que remetem a outro CEST não contam: só mudam o
// CEST, não a sujeição à ST. Devolve as palavras (vazio = sem restrição).
const IGNORAR = new Set(
  (
    "para com sem que dos das nos nas uma uns outro outra outros outras seu sua seus suas " +
    "mesmo mesma inclusive incluido incluida incluindo qualquer tipo demais tal como " +
    "exemplo ainda nao nem entre este esta artigo artefato semelhante afim produto parte " +
    "embalagem lata garrafa vidro barril copo jarra descartavel retornavel capacidade litro " +
    "igual superior inferior acondicionado venda retalho exceto excetos classificado descrito " +
    "cest item posicao codigo neutra positiva negativa lista demais dez vinte"
  ).split(" "),
);

const semAcento = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Singular aproximado: "minerais" → "mineral", "tubos" → "tubo", "ações" → "acao"
const singular = (w) =>
  w
    .replace(/(oes|aes)$/, "ao")
    .replace(/ais$/, "al")
    .replace(/eis$/, "el")
    .replace(/ns$/, "m")
    .replace(/([rz])es$/, "$1")
    .replace(/s$/, "");

// Exceções que remetem a outro item da ST: "exceto os descritos nos CEST ..."
const semExcecaoPorCest = (texto) =>
  String(texto ?? "").replace(
    /,?\s*excet\w*\s+(o|a|os|as)?\s*(itens\s+)?(classificad|descrit)\w*\s+n\w*\s+CEST[^;.]*/gi,
    " ",
  );

// A lista também passa pelo singular ("demais" → "demai")
let ignoradasNoSingular = null;
const ignoradas = () => (ignoradasNoSingular ??= new Set([...IGNORAR].map(singular)));

const palavrasDe = (texto, extras = new Set()) =>
  (semAcento(texto).match(/[a-z]{4,}/g) ?? [])
    .map(singular)
    .filter((w) => !ignoradas().has(w) && !extras.has(w));

// `ignorar`: palavras a mais que não contam (no singular e sem acento)
export function restricaoDoItem(descricao, textosOficiais, ignorar = []) {
  const extras = new Set(ignorar.map(singular));
  const oficiais = new Set(palavrasDe(textosOficiais.join(" ")));
  const originais = semExcecaoPorCest(descricao).match(/[\p{L}]{4,}/gu) ?? [];
  const faltam = [];
  for (const original of originais) {
    const [w] = palavrasDe(original, extras);
    if (w && !oficiais.has(w) && !faltam.some((f) => palavrasDe(f)[0] === w)) {
      faltam.push(original.toLowerCase());
    }
  }
  return faltam;
}

// Conferências da extração. `existeNoNcm(codigo)` diz se o código (4 a 8
// dígitos) existe na Tabela NCM oficial, em qualquer nível.
export function conferirAnexo({ itens, remissoes = [] }, existeNoNcm) {
  const erros = [];
  const avisos = [];
  const comNcm = itens.filter((i) => i.ncms.length);

  if (itens.length < 50) erros.push(`Só ${itens.length} itens lidos: o layout do PDF mudou?`);

  const foraDaTabela = comNcm.flatMap((i) =>
    i.ncms.filter((c) => !existeNoNcm(c)).map((c) => `${i.item}: ${c}`),
  );
  if (foraDaTabela.length) {
    erros.push(`NCM que não existe na Tabela NCM oficial: ${foraDaTabela.join(", ")}`);
  }

  // Saltos no mesmo nível (3.4 → 3.6) indicam linha perdida
  const saltos = [];
  for (let k = 1; k < itens.length; k++) {
    const a = itens[k - 1].item.split(".");
    const b = itens[k].item.split(".");
    if (
      a.length === b.length &&
      a.slice(0, -1).join(".") === b.slice(0, -1).join(".") &&
      Number(b.at(-1)) - Number(a.at(-1)) > 1
    ) {
      saltos.push(`${itens[k - 1].item} → ${itens[k].item}`);
    }
  }
  if (saltos.length) erros.push(`Numeração com saltos: ${saltos.join(", ")}`);

  // Itens vigentes sem NCM: os que remetem a outro anexo (ex.: autopeças no
  // Conv. ICMS 142/18) não são cobertos pela comparação
  const semNcm = itens.filter((i) => !i.titulo && !i.revogado && !i.ncms.length);
  // O texto da remissão nem sempre cai na própria linha (no 1.1 ele fica
  // entre o título e o item): o item sem NCM logo após um título também conta
  const naoCobertos = semNcm.filter(
    (i) =>
      /Ver o Anexo/i.test(`${i.descricao} ${i.ncmTexto}`) ||
      itens[itens.indexOf(i) - 1]?.titulo,
  );
  const outros = semNcm.filter((i) => !naoCobertos.includes(i));
  if (naoCobertos.length || remissoes.length) {
    avisos.push(
      `Fora da comparação (remetem a outro anexo, sem NCM): itens ${naoCobertos.map((i) => i.item).join(", ") || "—"}; ${remissoes.join("; ")}`,
    );
  }
  if (outros.length) erros.push(`Itens sem NCM: ${outros.map((i) => i.item).join(", ")}`);

  return { erros, avisos, naoCobertos: naoCobertos.map((i) => i.item) };
}

// Texto do PDF com a posição de cada trecho (pdfjs-dist). y = distância do
// topo da página.
export async function extrairTrechos(dados) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(dados), verbosity: 0 }).promise;
  const trechos = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const pagina = await doc.getPage(p);
      const { height } = pagina.getViewport({ scale: 1 });
      const { items } = await pagina.getTextContent();
      for (const it of items) {
        if (!it.str?.trim()) continue;
        trechos.push({
          p,
          x: Math.round(it.transform[4] * 10) / 10,
          y: Math.round((height - it.transform[5]) * 10) / 10,
          s: it.str,
        });
      }
    }
  } finally {
    await doc.destroy();
  }
  return trechos;
}
