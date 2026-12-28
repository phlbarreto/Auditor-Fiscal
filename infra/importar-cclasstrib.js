// Importa a tabela cClassTrib (planilha do Portal Nacional da NF-e) como uma
// nova versão ativa.
//
//   npm run cclasstrib:importar                       → *cClassTrib*.xlsx mais recente em assets/ (.env)
//   npm run cclasstrib:importar -- caminho/tabela.xlsx
//   npm run cclasstrib:importar:homolog | :producao   → .env.homolog | .env.producao
//   --opcional: sem arquivo em assets/, só avisa (usado pelo npm run dev)
//
// Idempotente: o mesmo arquivo (sha256) só garante que a versão é a ativa.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import readXlsxFile, { readSheetNames } from "read-excel-file/node";
import { arquivoDoArgv, exigirBanco, sair } from "./ambiente.js";
import { abaDosCodigos, conferirCClassTrib, lerCClassTrib, versaoDoArquivo } from "./cclasstrib.js";

const opcional = process.argv.includes("--opcional");

function arquivoDaTabela() {
  const informado = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (informado) return informado;
  let arquivos = [];
  try {
    arquivos = readdirSync("assets").filter((f) => /cClassTrib.*\.xlsx$/i.test(f));
  } catch {
    // sem pasta assets
  }
  return (
    arquivos
      .map((f) => path.join("assets", f))
      .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs)
      .at(-1) ?? null
  );
}

exigirBanco(arquivoDoArgv());

const arquivo = arquivoDaTabela();
if (!arquivo) {
  const msg =
    "Nenhuma tabela cClassTrib encontrada em assets/ (*cClassTrib*.xlsx). " +
    "Baixe a versão vigente no Portal Nacional da NF-e (Documentos > Diversos).";
  if (opcional) {
    console.warn(`⚠ ${msg} A classificação de IBS/CBS ficará indisponível.`);
    process.exit(0);
  }
  sair(msg);
}

const hash = createHash("sha256").update(readFileSync(arquivo)).digest("hex");
const aba = abaDosCodigos(await readSheetNames(arquivo));
if (!aba) sair(`${arquivo}: aba "cClass ..." não encontrada`);

let itens;
try {
  itens = lerCClassTrib(await readXlsxFile(arquivo, { sheet: aba }));
} catch (error) {
  sair(`${arquivo}: ${error.message}`);
}
const erros = conferirCClassTrib(itens);
if (erros.length) sair(`A tabela não passou nas conferências (nada foi gravado):\n  - ${erros.join("\n  - ")}`);

const versao = versaoDoArquivo(path.basename(arquivo)) ?? "?";
const publicacao = /\d{4}-\d{2}-\d{2}/.exec(aba)?.[0] ?? null;

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const existe = await client.query("SELECT to_regclass('public.cclasstrib_versoes') AS t");
  if (!existe.rows[0].t) sair("Tabela cclasstrib_versoes não existe: rode as migrations");

  await client.query("BEGIN");
  const anterior = await client.query("SELECT id FROM cclasstrib_versoes WHERE hash = $1", [hash]);
  let versaoId = anterior.rows[0]?.id;
  if (versaoId) {
    console.log(`Tabela cClassTrib v${versao} já importada.`);
  } else {
    const nova = await client.query(
      `INSERT INTO cclasstrib_versoes (versao, publicacao, arquivo, hash, total)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [versao, publicacao, path.basename(arquivo), hash, itens.length],
    );
    versaoId = nova.rows[0].id;
    const coluna = (fn) => itens.map(fn);
    await client.query(
      `INSERT INTO cclasstrib (versao_id, codigo, cst, nome, descricao, lc, tipo_aliquota,
                               p_red_ibs, p_red_cbs, anexo, nfe, nfce,
                               inicio_vigencia, fim_vigencia)
       SELECT $1, * FROM unnest($2::char(6)[], $3::char(3)[], $4::text[], $5::text[],
                                $6::text[], $7::varchar[], $8::numeric[], $9::numeric[],
                                $10::smallint[], $11::boolean[], $12::boolean[],
                                $13::date[], $14::date[])`,
      [
        versaoId,
        coluna((i) => i.codigo),
        coluna((i) => i.cst),
        coluna((i) => i.nome),
        coluna((i) => i.descricao),
        coluna((i) => i.lc),
        coluna((i) => i.tipoAliquota),
        coluna((i) => i.pRedIbs),
        coluna((i) => i.pRedCbs),
        coluna((i) => i.anexo),
        coluna((i) => i.nfe),
        coluna((i) => i.nfce),
        coluna((i) => i.inicioVigencia),
        coluna((i) => i.fimVigencia),
      ],
    );
    console.log(
      `✔ Tabela cClassTrib v${versao} (${publicacao ?? "sem data"}) importada: ${itens.length} códigos, ` +
        `${itens.filter((i) => i.nfe).length} válidos na NF-e`,
    );
  }
  await client.query("UPDATE cclasstrib_versoes SET ativa = false WHERE ativa AND id <> $1", [versaoId]);
  await client.query("UPDATE cclasstrib_versoes SET ativa = true WHERE id = $1", [versaoId]);
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  sair(`Falha ao importar a tabela cClassTrib: ${error.message}`);
} finally {
  await client.end();
}
