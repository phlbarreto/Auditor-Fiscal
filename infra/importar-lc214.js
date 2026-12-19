// Importa os anexos de bens da LC 214/2025 (texto compilado do Planalto, HTML)
// como uma nova versão ativa.
//
//   npm run lc214:importar                       → assets/lcp214.htm (.env)
//   npm run lc214:importar -- caminho/lcp214.htm
//   npm run lc214:importar:homolog | :producao   → .env.homolog | .env.producao
//   --opcional: sem arquivo em assets/, só avisa (usado pelo npm run dev)
//
// Precisa da Tabela NCM (conferência dos códigos e texto para a restrição) e,
// para conferir a ligação anexo → cClassTrib, da tabela cClassTrib.
// Idempotente: o mesmo arquivo (sha256) só garante que a versão é a ativa.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { arquivoDoArgv, exigirBanco, sair } from "./ambiente.js";
import { restricaoDoItem } from "./anexo-st.js";
import { IGNORAR_LC214, conferirLc214, lerAnexosLc214 } from "./lc214.js";

const opcional = process.argv.includes("--opcional");
const PADRAO = path.join("assets", "lcp214.htm");

exigirBanco(arquivoDoArgv());

const arquivo = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? PADRAO;
if (!existsSync(arquivo)) {
  const msg = `${arquivo} não encontrado. Salve o texto compilado da LC 214/2025 (planalto.gov.br) em assets/lcp214.htm.`;
  if (opcional) {
    console.warn(`⚠ ${msg} A classificação de IBS/CBS ficará sem os anexos.`);
    process.exit(0);
  }
  sair(msg);
}

const dados = readFileSync(arquivo);
const hash = createHash("sha256").update(dados).digest("hex");
// O Planalto publica em windows-1252
const html = new TextDecoder(/charset=utf-8/i.test(dados.subarray(0, 2000).toString()) ? "utf-8" : "windows-1252").decode(dados);

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const existe = await client.query("SELECT to_regclass('public.lc214_versoes') AS t");
  if (!existe.rows[0].t) sair("Tabela lc214_versoes não existe: rode as migrations");

  const anterior = await client.query("SELECT id FROM lc214_versoes WHERE hash = $1", [hash]);
  if (anterior.rows[0]) {
    await client.query("BEGIN");
    await client.query("UPDATE lc214_versoes SET ativa = false WHERE ativa AND id <> $1", [anterior.rows[0].id]);
    await client.query("UPDATE lc214_versoes SET ativa = true WHERE id = $1", [anterior.rows[0].id]);
    await client.query("COMMIT");
    console.log("Anexos da LC 214 (mesmo arquivo) já importados.");
    process.exit(0);
  }

  const ncm = await client.query(
    `SELECT n.codigo, n.caminho FROM ncm n JOIN ncm_versoes v ON v.id = n.versao_id AND v.ativa`,
  );
  if (!ncm.rowCount) {
    const msg = "A Tabela NCM oficial ainda não foi importada: rode `npm run ncm:importar` antes.";
    if (opcional) {
      console.warn(`⚠ ${msg} Os anexos da LC 214 não foram importados.`);
      process.exit(0);
    }
    sair(msg);
  }
  const prefixos = new Set();
  for (const { codigo } of ncm.rows) {
    for (let k = 2; k <= codigo.length; k++) prefixos.add(codigo.slice(0, k));
  }

  let lidos;
  try {
    lidos = lerAnexosLc214(html);
  } catch (error) {
    sair(`${arquivo}: ${error.message}`);
  }
  const { erros, avisos } = conferirLc214(lidos, (c) => prefixos.has(c));
  const vigentes = lidos.anexos.filter((a) => !a.revogado);
  const itens = lidos.itens.filter((i) => !i.titulo);
  console.log(
    `LC 214/2025: ${vigentes.length} anexos de bens vigentes (${vigentes.map((a) => a.romano).join(", ")}), ${itens.length} itens` +
      (lidos.anexos.some((a) => a.revogado)
        ? `; revogados: ${lidos.anexos.filter((a) => a.revogado).map((a) => a.romano).join(", ")}`
        : ""),
  );
  for (const aviso of avisos) console.warn(`  ⚠ ${aviso}`);
  if (erros.length) {
    sair(`A leitura não passou nas conferências (nada foi gravado):\n  - ${erros.join("\n  - ")}`);
  }

  // Ligação anexo → cClassTrib (conferida se a tabela cClassTrib já existir)
  const cclass = await client.query(
    `SELECT c.anexo, c.codigo, c.nfce FROM cclasstrib c
     JOIN cclasstrib_versoes v ON v.id = c.versao_id AND v.ativa
     WHERE c.anexo IS NOT NULL AND c.nfe`,
  );
  if (!cclass.rowCount) {
    console.warn("  ⚠ Tabela cClassTrib não importada: a ligação anexo → cClassTrib não foi conferida.");
  } else {
    const semCodigo = vigentes.filter(
      (a) => cclass.rows.filter((c) => c.anexo === a.numero && c.nfce).length !== 1,
    );
    if (semCodigo.length) {
      sair(
        `Anexo(s) sem um único cClassTrib de venda (NF-e e NFC-e) na tabela ativa: ${semCodigo.map((a) => a.romano).join(", ")}`,
      );
    }
  }

  // Restrição: anexo de finalidade (uso) ou palavras do item que estreitam o NCM
  const anexoPorNumero = new Map(lidos.anexos.map((a) => [a.numero, a]));
  for (const item of itens) {
    const anexo = anexoPorNumero.get(item.anexo);
    item.finalidade = anexo.finalidade;
    if (anexo.finalidade) {
      item.restricao = [];
      continue;
    }
    const textos = ncm.rows
      .filter((n) => item.ncms.some((c) => n.codigo.startsWith(c) || c.startsWith(n.codigo)))
      .map((n) => n.caminho);
    const descricao = item.descricao.replace(/\bexce(t|ç)[\s\S]*$/i, "");
    item.restricao = restricaoDoItem(descricao, textos, IGNORAR_LC214);
  }
  const livres = itens.filter((i) => !i.finalidade && !i.restricao.length).length;
  console.log(
    `  ${livres} itens cobrem o NCM inteiro; ${itens.length - livres} dependem da descrição ou do uso do produto (revisão manual)`,
  );

  await client.query("BEGIN");
  const nova = await client.query(
    "INSERT INTO lc214_versoes (arquivo, hash, total) VALUES ($1, $2, $3) RETURNING id",
    [path.basename(arquivo), hash, itens.length],
  );
  const versaoId = nova.rows[0].id;
  const coluna = (fn) => itens.map(fn);
  await client.query(
    `INSERT INTO lc214_itens (versao_id, anexo, item, ordem, titulo_anexo, grupo, descricao,
                              ncm_texto, ncms, excecoes, finalidade, restricao)
     SELECT $1, i.anexo, i.item, i.ordem, i.titulo_anexo, i.grupo, i.descricao, i.ncm_texto,
            string_to_array(i.ncms, ','), string_to_array(i.excecoes, ','), i.finalidade,
            string_to_array(i.restricao, '|')
     FROM unnest($2::smallint[], $3::varchar[], $4::integer[], $5::text[], $6::text[],
                 $7::text[], $8::text[], $9::text[], $10::text[], $11::text[], $12::text[])
       AS i(anexo, item, ordem, titulo_anexo, grupo, descricao, ncm_texto, ncms, excecoes,
            finalidade, restricao)`,
    [
      versaoId,
      coluna((i) => i.anexo),
      coluna((i) => i.item),
      coluna((_, k) => k + 1),
      coluna((i) => anexoPorNumero.get(i.anexo).titulo),
      coluna((i) => i.grupo),
      coluna((i) => i.descricao),
      coluna((i) => i.ncmTexto),
      coluna((i) => i.ncms.join(",")),
      coluna((i) => i.excecoes.join(",")),
      coluna((i) => i.finalidade),
      coluna((i) => i.restricao.join("|")),
    ],
  );
  await client.query("UPDATE lc214_versoes SET ativa = false WHERE ativa AND id <> $1", [versaoId]);
  await client.query("UPDATE lc214_versoes SET ativa = true WHERE id = $1", [versaoId]);
  await client.query("COMMIT");
  console.log(`✔ Anexos da LC 214 importados: ${itens.length} itens`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  sair(`Falha ao importar os anexos da LC 214: ${error.message}`);
} finally {
  await client.end();
}
