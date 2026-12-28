// Cria (ou atualiza) o usuário administrador, com as permissões adm_site e
// fiscal.
//
//   npm run seed:admin            → .env (banco local)
//   npm run seed:admin:homolog    → .env.homolog (Neon staging)
//   npm run seed:admin:producao   → .env.producao (Neon produção)
//
// Variáveis obrigatórias (no arquivo de ambiente ou no shell, que tem
// precedência): DATABASE_URL, SEED_NOME, SEED_EMAIL e SEED_SENHA.
//
// No banco local pode rodar sempre (atualiza senha e permissões). Fora dele,
// só se ainda não existir nenhum usuário com adm_site: o seed serve para
// criar o primeiro administrador de um banco novo, não para trocar senha.
import pg from "pg";
import bcrypt from "bcrypt";
import { arquivoDoArgv, exigirAmbiente, sair as falhar } from "./ambiente.js";

const PERMISSOES = ["adm_site", "fiscal"];

const arquivoEnv = arquivoDoArgv();
exigirAmbiente(arquivoEnv);

const { DATABASE_URL, SEED_EMAIL, SEED_SENHA } = process.env;
const SEED_NOME = process.env.SEED_NOME.trim();

const { hostname, pathname } = new URL(DATABASE_URL);
const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname);
console.log(
  `Banco: ${pathname.slice(1)} (${local ? "local" : hostname}; ${arquivoEnv})`,
);

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();

try {
  const tabela = await client.query("SELECT to_regclass('public.users') AS t");
  if (!tabela.rows[0].t) {
    falhar("Tabela users não existe: rode as migrations antes do seed");
  }

  const admins = await client.query(
    "SELECT count(*)::int AS n FROM users WHERE 'adm_site' = ANY(features)",
  );
  if (!local && admins.rows[0].n > 0) {
    falhar(
      `Já existe usuário com adm_site neste banco (${admins.rows[0].n}). ` +
        "Fora do banco local o seed só cria o primeiro administrador.",
    );
  }

  const hash = await bcrypt.hash(SEED_SENHA, 10);
  const resultado = await client.query(
    `INSERT INTO users (name, email, password, features)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE SET
       password = EXCLUDED.password,
       features = ARRAY(
         SELECT DISTINCT unnest(users.features || EXCLUDED.features)
       ),
       updated_at = timezone('utc', now())
     RETURNING email, features, (xmax = 0) AS criado`,
    [SEED_NOME, SEED_EMAIL, hash, PERMISSOES],
  );

  const { email, features, criado } = resultado.rows[0];
  console.log(
    `✔ Usuário ${email} ${criado ? "criado" : "atualizado"} com ${features.join(", ")}`,
  );
} finally {
  await client.end();
}
