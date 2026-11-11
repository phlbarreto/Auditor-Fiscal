// Cria (ou atualiza) o usuário administrador, com as permissões adm_site e
// fiscal.
//
//   npm run seed:admin            → .env (banco local)
//   npm run seed:admin:homolog    → .env.homolog (Neon staging)
//   npm run seed:admin:producao   → .env.producao (Neon produção)
//
// Variáveis (no arquivo de ambiente ou no shell, que tem precedência):
// DATABASE_URL, SEED_EMAIL, SEED_SENHA e SEED_NOME (opcional).
//
// No banco local pode rodar sempre (atualiza senha e permissões). Fora dele,
// só se ainda não existir nenhum usuário com adm_site: o seed serve para
// criar o primeiro administrador de um banco novo, não para trocar senha.
import pg from "pg";
import bcrypt from "bcrypt";

const PERMISSOES = ["adm_site", "fiscal"];

const arquivoEnv = process.argv.includes("--producao")
  ? ".env.producao"
  : process.argv.includes("--homolog")
    ? ".env.homolog"
    : ".env";

function falhar(mensagem) {
  console.error(`\n✖ ${mensagem}\n`);
  process.exit(1);
}

try {
  // Não sobrescreve variáveis já definidas no shell
  process.loadEnvFile(arquivoEnv);
} catch {
  falhar(`Arquivo ${arquivoEnv} não encontrado`);
}

const { DATABASE_URL, SEED_EMAIL, SEED_SENHA } = process.env;
const SEED_NOME = (process.env.SEED_NOME || "Administrador").trim();

if (!DATABASE_URL) falhar(`DATABASE_URL não definida em ${arquivoEnv}`);
if (!SEED_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(SEED_EMAIL)) {
  falhar("SEED_EMAIL ausente ou inválido");
}
// Mesmas regras do cadastro (server/schemas/usuario.ts)
if (!SEED_SENHA || SEED_SENHA.length < 8 || SEED_SENHA.length > 72) {
  falhar("SEED_SENHA deve ter de 8 a 72 caracteres");
}
if (!SEED_NOME || SEED_NOME.length > 30) {
  falhar("SEED_NOME deve ter de 1 a 30 caracteres");
}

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
