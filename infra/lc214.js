// Leitura dos anexos de BENS da LC 214/2025 (reduções de alíquota do IBS e da
// CBS) a partir do texto compilado do Planalto (HTML). JS puro: usado pelo
// script de importação e testado no vitest.
//
// Cada anexo é uma tabela ITEM | DESCRIÇÃO | NCM/SH. Nos anexos I, VII, VIII e
// XV não há coluna de NCM: o código vem dentro da descrição ("Arroz das
// subposições 1006.20 e 1006.30 e do código 1006.40.00 da NCM/SH"), às vezes
// com exceções ("exceto os cogumelos ... da subposição 0709.5"). O texto
// riscado (<strike>) é redação revogada e é removido.
//
// Restrição: nos anexos de FINALIDADE (dispositivos médicos, acessibilidade,
// nutrição enteral, insumos agropecuários) o NCM nunca basta, porque a
// redução depende do uso do produto — a restrição é do anexo inteiro. Nos
// demais, vale a regra de palavras (restricaoDoItem): "Papel higiênico
// 4818.10.00" cobre o NCM; "Água sanitária 3808.94.19" não cobre um cloro de
// piscina com o mesmo NCM.

const ROMANOS = [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII",
  "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI",
];

// Anexos de bens (os demais são serviços, NBS, ou alíquotas)
export const ANEXOS_BENS = [1, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15];

export const FINALIDADE = {
  4: "dispositivos médicos",
  5: "dispositivos de acessibilidade para pessoas com deficiência",
  6: "composições para nutrição enteral ou parenteral e fórmulas para erros inatos do metabolismo",
  9: "insumos agropecuários e aquícolas",
  12: "dispositivos médicos",
  13: "dispositivos de acessibilidade para pessoas com deficiência",
};

// Palavras do texto da lei que não restringem o produto
export const IGNORAR_LC214 = [
  "subposicao", "conformidade", "requisito", "legislacao", "especifica", "relativo",
  "consumo", "direto", "populacao", "seguinte", "ncmsh", "inclusive", "fresco",
  "classificada", "ambos", "pela", "ressalvado", "relacionado", "anexo", "capitulo", "origem",
];

export const romanoParaNumero = (r) => ROMANOS.indexOf(r) + 1;

export const limparHtml = (html) =>
  String(html ?? "")
    .replace(/<strike[\s\S]*?<\/strike>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

// Códigos com ponto ("1006.20", "0401.10.10", "0407.2", "07.01", "07.02.00.00")
// e capítulos ("Capítulo 31"). Na coluna NCM/SH também vale o código sem ponto
const RE_COM_PONTO = /\b(\d{4}(?:\.\d{1,2}){1,2}|\d{2}\.\d{2}(?:\.\d{2}){0,2})\b/g;
const RE_CAPITULO = /Cap[ií]tulos?\s+(\d{1,2})\b/gi;
const RE_SEM_PONTO = /\b(\d{4}|\d{8})\b/g;

export function codigosDoTexto(texto, { semPonto = false } = {}) {
  const t = String(texto ?? "");
  const codigos = [
    ...[...t.matchAll(RE_COM_PONTO)].map((m) => m[1].replace(/\D/g, "")),
    ...[...t.matchAll(RE_CAPITULO)].map((m) => m[1].padStart(2, "0")),
    ...(semPonto ? [...t.replace(RE_COM_PONTO, " ").matchAll(RE_SEM_PONTO)].map((m) => m[1]) : []),
  ];
  return [...new Set(codigos.filter((c) => c.length >= 2 && c.length <= 8))];
}

// Inclusões e exceções da descrição: dentro de cada trecho (separado por ";"
// ou por "a)", "b)"...), os códigos depois de "exceto"/"exclusive" são exceções
export function inclusoesEExcecoes(descricao) {
  const trechos = String(descricao ?? "").split(/;|\s(?=[a-z]\)\s)/);
  const inclusoes = [];
  const excecoes = [];
  for (const trecho of trechos) {
    const corte = trecho.search(/\bexce(t|ç)|\bexclu/i);
    const antes = corte < 0 ? trecho : trecho.slice(0, corte);
    const depois = corte < 0 ? "" : trecho.slice(corte);
    inclusoes.push(...codigosDoTexto(antes));
    excecoes.push(...codigosDoTexto(depois));
  }
  return { inclusoes: [...new Set(inclusoes)], excecoes: [...new Set(excecoes)] };
}

// Posições dos títulos "ANEXO I" ... "ANEXO XVI" (a 1ª série do documento;
// depois vêm os anexos da LC 123 alterados pela LC 214, com a mesma numeração)
function localizarAnexos(html) {
  const posicoes = [];
  let de = 0;
  for (const r of ROMANOS) {
    const re = new RegExp(`>\\s*ANEXO\\s+${r}\\s*<`, "g");
    re.lastIndex = de;
    const m = re.exec(html);
    if (!m) break;
    posicoes.push({ numero: romanoParaNumero(r), romano: r, inicio: m.index });
    de = m.index + 10;
  }
  return posicoes.map((p, k) => ({
    ...p,
    fim: posicoes[k + 1]?.inicio ?? p.inicio + 400_000,
  }));
}

export function lerAnexosLc214(html) {
  const posicoes = localizarAnexos(html);
  if (posicoes.length < 15) {
    throw new Error(`Só ${posicoes.length} anexos encontrados: não parece o texto da LC 214/2025`);
  }

  const anexos = [];
  const itens = [];
  for (const p of posicoes.filter((x) => ANEXOS_BENS.includes(x.numero))) {
    const bloco = html.slice(p.inicio, p.fim);
    const inicioTabela = bloco.search(/<table/i);
    const titulo = limparHtml(bloco.slice(0, inicioTabela < 0 ? 600 : inicioTabela))
      .replace(/^>?\s*ANEXO\s+[IVX]+\s*/, "");
    const revogado = /\(Revogado/i.test(titulo);
    anexos.push({
      numero: p.numero,
      romano: p.romano,
      titulo: titulo.replace(/\(Revogado[^)]*\)\s*/i, "").trim(),
      revogado,
      finalidade: FINALIDADE[p.numero] ?? null,
    });
    if (revogado) continue;

    let grupo = null;
    // Item com rowspan: as linhas seguintes trazem só a célula do NCM
    let continuacao = 0;
    for (const tr of bloco.matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
      const tds = [...tr[0].matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)];
      const celulas = tds.map((c) => limparHtml(c[2]));
      if (continuacao > 0) {
        continuacao--;
        const anterior = itens.at(-1);
        if (anterior && celulas.length === 1) {
          anterior.ncms = [...new Set([...anterior.ncms, ...codigosDoTexto(celulas[0], { semPonto: true })])];
          anterior.ncmTexto = [anterior.ncmTexto, celulas[0]].filter(Boolean).join(" ");
          continue;
        }
      }
      const [item, descricao = "", colunaNcm = null] = celulas;
      if (!/^\d+(\.\d+)?$/.test(item ?? "")) continue;
      continuacao = Number(/rowspan="?(\d+)/i.exec(tds[0][1])?.[1] ?? 1) - 1;

      const temColuna = celulas.length >= 3;
      const { inclusoes, excecoes } = inclusoesEExcecoes(descricao);
      const ncms = temColuna ? codigosDoTexto(colunaNcm, { semPonto: true }) : inclusoes;
      // Item-título (ex.: "1 ACESSÓRIOS E ADAPTAÇÕES ...") com subitens "1.1", "1.2"
      const titulo = !ncms.length && !item.includes(".");
      if (titulo) grupo = descricao;
      else if (!item.includes(".")) grupo = null;
      itens.push({
        anexo: p.numero,
        item,
        titulo,
        grupo: item.includes(".") ? grupo : null,
        descricao,
        ncmTexto: temColuna ? colunaNcm || null : null,
        ncms,
        excecoes,
      });
    }
  }
  return { anexos, itens };
}

// existeNoNcm(codigo): o código (2 a 8 dígitos) existe na Tabela NCM oficial.
// NCM inexistente é AVISO: a própria lei cita alguns códigos que não existem
// na tabela vigente (ex.: 1410.90.00 no Anexo IX); eles só não casam com nada
export function conferirLc214({ anexos, itens }, existeNoNcm) {
  const erros = [];
  const avisos = [];
  const vigentes = anexos.filter((a) => !a.revogado);
  if (vigentes.length < 9) erros.push(`Só ${vigentes.length} anexos de bens vigentes lidos`);
  for (const a of vigentes) {
    const doAnexo = itens.filter((i) => i.anexo === a.numero && !i.titulo);
    if (!doAnexo.length) erros.push(`Anexo ${a.romano} sem itens`);
  }
  const semNcm = itens.filter((i) => !i.titulo && !i.ncms.length);
  if (semNcm.length) {
    erros.push(
      `Itens sem NCM: ${semNcm.map((i) => `Anexo ${ROMANOS[i.anexo - 1]} item ${i.item}`).join(", ")}`,
    );
  }
  const fora = itens.flatMap((i) =>
    [...i.ncms, ...i.excecoes]
      .filter((c) => !existeNoNcm(c))
      .map((c) => `Anexo ${ROMANOS[i.anexo - 1]} item ${i.item}: ${c}`),
  );
  if (fora.length) {
    avisos.push(`Códigos citados na lei que não existem na Tabela NCM vigente: ${fora.join(", ")}`);
  }
  return { erros, avisos };
}
