// Importa o Anexo 1 do RICMS/BA (PDF da SEFAZ-BA) como uma nova versão ativa.
//
//   npm run st:importar                        → anexo1-*.pdf mais recente em assets/ (.env)
//   npm run st:importar -- caminho/anexo.pdf
//   npm run st:importar:homolog | :producao    → .env.homolog | .env.producao
//   --opcional: sem arquivo em assets/, só avisa (usado pelo npm run dev)
//
// Antes de gravar, confere a extração: todo NCM tem que existir na Tabela NCM
// oficial (importe-a antes com `npm run ncm:importar`) e a numeração não pode
// ter saltos. Se alguma conferência falhar, nada é gravado.
// Idempotente: o mesmo PDF (sha256) só garante que a versão é a ativa.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { arquivoDoArgv, exigirBanco, sair } from "./ambiente.js";
import { conferirAnexo, extrairTrechos, lerAnexo, restricaoDoItem } from "./anexo-st.js";

const UF = "BA";
const opcional = process.argv.includes("--opcional");

function arquivoDoAnexo() {
  const informado = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (informado) return informado;

  let arquivos = [];
  try {
    arquivos = readdirSync("assets").filter((f) => /^anexo1.*\.pdf$/i.test(f));
  } catch {
    // sem pasta assets
  }
  // O mais recente pela data do arquivo (o nome nem sempre traz a data)
  const maisRecente = arquivos
    .map((f) => path.join("assets", f))
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs)
    .at(-1);
  return maisRecente ?? null;
}

const arquivoEnv = arquivoDoArgv();
exigirBanco(arquivoEnv);

const arquivo = arquivoDoAnexo();
if (!arquivo) {
  const msg =
    "Nenhum Anexo 1 encontrado em assets/ (anexo1*.pdf). " +
    "Baixe o PDF vigente do Anexo 1 do RICMS/BA no site da SEFAZ-BA.";
  if (opcional) {
    console.warn(`⚠ ${msg} A correção de ICMS ficará indisponível.`);
    process.exit(0);
  }
  sair(msg);
}

const dados = readFileSync(arquivo);
const hash = createHash("sha256").update(dados).digest("hex");

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  const existe = await client.query(
    "SELECT to_regclass('public.st_anexo_versoes') AS t",
  );
  if (!existe.rows[0].t) sair("Tabela st_anexo_versoes não existe: rode as migrations");

  const anterior = await client.query(
    "SELECT id, vigencia FROM st_anexo_versoes WHERE uf = $1 AND hash = $2",
    [UF, hash],
  );
  if (anterior.rows[0]) {
    await client.query("BEGIN");
    await client.query(
      "UPDATE st_anexo_versoes SET ativa = false WHERE uf = $1 AND ativa AND id <> $2",
      [UF, anterior.rows[0].id],
    );
    await client.query("UPDATE st_anexo_versoes SET ativa = true WHERE id = $1", [
      anterior.rows[0].id,
    ]);
    await client.query("COMMIT");
    console.log(`Anexo 1 (${UF}) "${anterior.rows[0].vigencia}" já importado.`);
    process.exit(0);
  }

  // Tabela NCM oficial: conferência dos códigos e texto para a restrição
  const ncm = await client.query(
    `SELECT n.codigo, n.caminho FROM ncm n
     JOIN ncm_versoes v ON v.id = n.versao_id AND v.ativa`,
  );
  if (!ncm.rowCount) {
    const msg = "A Tabela NCM oficial ainda não foi importada: rode `npm run ncm:importar` antes.";
    if (opcional) {
      console.warn(`⚠ ${msg} O Anexo 1 não foi importado.`);
      process.exit(0);
    }
    sair(msg);
  }
  const oficiais = ncm.rows;
  const prefixos = new Set();
  for (const { codigo } of oficiais) {
    for (let k = 4; k <= codigo.length; k++) prefixos.add(codigo.slice(0, k));
  }

  let anexo;
  try {
    anexo = lerAnexo(await extrairTrechos(dados));
  } catch (error) {
    sair(`${arquivo}: ${error.message}`);
  }
  const conferencia = conferirAnexo(anexo, (codigo) => prefixos.has(codigo));
  const comNcm = anexo.itens.filter((i) => i.ncms.length);

  console.log(`Anexo 1 (${UF}): ${anexo.vigencia}`);
  console.log(`  ${anexo.ato}`);
  console.log(
    `  ${anexo.itens.length} itens (${comNcm.length} com NCM, ${comNcm.reduce((s, i) => s + i.ncms.length, 0)} códigos; ` +
      `${anexo.itens.filter((i) => i.revogado).length} revogados); ` +
      `${anexo.descartados.length} linhas de redação anterior descartadas`,
  );
  for (const aviso of conferencia.avisos) console.warn(`  ⚠ ${aviso}`);
  if (conferencia.erros.length) {
    sair(
      `A extração do PDF não passou nas conferências (nada foi gravado):\n  - ${conferencia.erros.join("\n  - ")}`,
    );
  }

  // Restrição de cada item: texto oficial do código e de tudo abaixo dele
  for (const item of comNcm) {
    const textos = oficiais
      .filter((n) => item.ncms.some((c) => n.codigo.startsWith(c) || c.startsWith(n.codigo)))
      .map((n) => n.caminho);
    item.restricao = restricaoDoItem(item.descricao, textos);
  }
  const livres = comNcm.filter((i) => !i.restricao.length).length;
  console.log(
    `  ${livres} itens cobrem o NCM inteiro; ${comNcm.length - livres} têm descrição mais estreita que o NCM (revisão manual)`,
  );

  await client.query("BEGIN");
  const nova = await client.query(
    `INSERT INTO st_anexo_versoes (uf, vigencia, ato, arquivo, hash, total, fora_da_comparacao)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      UF,
      anexo.vigencia.slice(0, 200),
      anexo.ato,
      path.basename(arquivo),
      hash,
      anexo.itens.length,
      [
        ...conferencia.naoCobertos.map((item) => `Item ${item}`),
        ...anexo.remissoes,
      ],
    ],
  );
  const versaoId = nova.rows[0].id;
  const coluna = (fn) => anexo.itens.map(fn);
  await client.query(
    `INSERT INTO st_anexo_itens (versao_id, item, ordem, segmento, titulo, revogado, cest,
                                 ncm_texto, ncms, descricao, restricao, acordos,
                                 mva_ajustada, mva_original, pagina)
     SELECT $1, i.item, i.ordem, i.segmento, i.titulo, i.revogado, i.cest, i.ncm_texto,
            string_to_array(i.ncms, ',')::varchar[], i.descricao,
            string_to_array(i.restricao, '|'), i.acordos, i.mva_ajustada, i.mva_original,
            i.pagina
     FROM unnest($2::varchar[], $3::integer[], $4::text[], $5::boolean[], $6::boolean[],
                 $7::varchar[], $8::text[], $9::text[], $10::text[], $11::text[],
                 $12::text[], $13::text[], $14::text[], $15::smallint[])
       AS i(item, ordem, segmento, titulo, revogado, cest, ncm_texto, ncms, descricao,
            restricao, acordos, mva_ajustada, mva_original, pagina)`,
    [
      versaoId,
      coluna((i) => i.item),
      coluna((_, k) => k + 1),
      coluna((i) => i.segmento),
      coluna((i) => i.titulo),
      coluna((i) => i.revogado),
      coluna((i) => i.cest),
      coluna((i) => i.ncmTexto),
      // arrays por item vão como texto (unnest não aceita array de arrays de tamanhos diferentes)
      coluna((i) => i.ncms.join(",")),
      coluna((i) => i.descricao),
      coluna((i) => (i.restricao ?? []).join("|")),
      coluna((i) => i.acordos),
      coluna((i) => i.mvaAjustada),
      coluna((i) => i.mvaOriginal),
      coluna((i) => i.pagina),
    ],
  );
  await client.query(
    "UPDATE st_anexo_versoes SET ativa = false WHERE uf = $1 AND ativa AND id <> $2",
    [UF, versaoId],
  );
  await client.query("UPDATE st_anexo_versoes SET ativa = true WHERE id = $1", [versaoId]);
  await client.query("COMMIT");
  console.log(`✔ Anexo 1 (${UF}) importado: ${anexo.itens.length} itens`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  sair(`Falha ao importar o Anexo 1: ${error.message}`);
} finally {
  await client.end();
}
