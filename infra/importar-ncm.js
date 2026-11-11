// Importa a Tabela NCM vigente do Siscomex (JSON) como uma nova versão ativa.
//
//   npm run ncm:importar                       → arquivo mais recente em assets/ (.env)
//   npm run ncm:importar -- caminho/tabela.json
//   npm run ncm:importar:homolog | :producao   → .env.homolog | .env.producao
//   --opcional: sem arquivo em assets/, só avisa (usado pelo npm run dev)
//
// Idempotente: se a mesma publicação (vigência + ato) já foi importada, só
// garante que ela é a versão ativa.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { arquivoDoArgv, exigirBanco, sair } from "./ambiente.js";
import { lerTabelaNcm } from "./ncm-tabela.js";

const LOTE = 1000;
const opcional = process.argv.includes("--opcional");

function arquivoDaTabela() {
  const informado = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (informado) return informado;

  let arquivos = [];
  try {
    arquivos = readdirSync("assets").filter((f) =>
      /^Tabela_NCM.*\.json$/i.test(f),
    );
  } catch {
    // sem pasta assets
  }
  // O nome traz a data (Tabela_NCM_Vigente_AAAAMMDD.json): o maior é o mais novo
  const maisRecente = arquivos.sort().at(-1);
  return maisRecente ? path.join("assets", maisRecente) : null;
}

const arquivoEnv = arquivoDoArgv();
exigirBanco(arquivoEnv);

const arquivo = arquivoDaTabela();
if (!arquivo) {
  const msg =
    "Nenhuma Tabela NCM encontrada em assets/ (Tabela_NCM_*.json). " +
    "Baixe a tabela vigente no Portal Único Siscomex.";
  if (opcional) {
    console.warn(`⚠ ${msg} A validação de NCM ficará indisponível.`);
    process.exit(0);
  }
  sair(msg);
}

let tabela;
try {
  tabela = lerTabelaNcm(readFileSync(arquivo, "utf8"));
} catch (error) {
  sair(`${arquivo}: ${error.message}`);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  const existe = await client.query(
    "SELECT to_regclass('public.ncm_versoes') AS t",
  );
  if (!existe.rows[0].t) sair("Tabela ncm_versoes não existe: rode as migrations");

  await client.query("BEGIN");

  const anterior = await client.query(
    "SELECT id FROM ncm_versoes WHERE vigencia = $1 AND ato = $2",
    [tabela.vigencia, tabela.ato],
  );

  let versaoId = anterior.rows[0]?.id;
  if (versaoId) {
    console.log(`Tabela NCM "${tabela.vigencia}" (${tabela.ato}) já importada.`);
  } else {
    const nova = await client.query(
      `INSERT INTO ncm_versoes (vigencia, ato, arquivo, total)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tabela.vigencia, tabela.ato, path.basename(arquivo), tabela.itens.length],
    );
    versaoId = nova.rows[0].id;

    for (let i = 0; i < tabela.itens.length; i += LOTE) {
      const lote = tabela.itens.slice(i, i + LOTE);
      const coluna = (campo) => lote.map((item) => item[campo]);
      await client.query(
        `INSERT INTO ncm (versao_id, codigo, codigo_formatado, nivel, descricao,
                          caminho, data_inicio, data_fim, ato)
         SELECT $1, * FROM unnest($2::varchar[], $3::varchar[], $4::smallint[],
                                  $5::text[], $6::text[], $7::date[], $8::date[],
                                  $9::varchar[])`,
        [
          versaoId,
          coluna("codigo"),
          coluna("codigoFormatado"),
          coluna("nivel"),
          coluna("descricao"),
          coluna("caminho"),
          coluna("dataInicio"),
          coluna("dataFim"),
          coluna("ato"),
        ],
      );
    }
    console.log(
      `✔ Tabela NCM "${tabela.vigencia}" (${tabela.ato}) importada: ${tabela.itens.length} códigos`,
    );
  }

  await client.query("UPDATE ncm_versoes SET ativa = false WHERE ativa AND id <> $1", [
    versaoId,
  ]);
  await client.query("UPDATE ncm_versoes SET ativa = true WHERE id = $1", [versaoId]);
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  sair(`Falha ao importar a tabela NCM: ${error.message}`);
} finally {
  await client.end();
}
