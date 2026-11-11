// Arquivos de ambiente dos scripts (seed, verificação do npm run dev) e a
// validação das variáveis. JS puro para rodar direto com `node`.
import { existsSync } from "node:fs";

// --homolog → .env.homolog (Neon staging); --producao → .env.producao
// (Neon produção); sem flag → .env (banco local)
export function arquivoDoArgv(argv = process.argv) {
  if (argv.includes("--producao")) return ".env.producao";
  if (argv.includes("--homolog")) return ".env.homolog";
  return ".env";
}

// Carrega o arquivo no process.env (variáveis já definidas no shell têm
// precedência)
export function carregarEnv(arquivo) {
  if (!existsSync(arquivo)) {
    throw new Error(
      `Arquivo ${arquivo} não encontrado. Copie o .env.example e preencha.`,
    );
  }
  process.loadEnvFile(arquivo);
}

// Lista o que falta ou está inválido (vazio = tudo certo). As regras de
// email, senha e nome são as mesmas do cadastro (server/schemas/usuario.ts)
export function errosDoAmbiente(env = process.env) {
  const erros = [];
  const { DATABASE_URL, SEED_EMAIL, SEED_SENHA, SEED_NOME } = env;

  if (!DATABASE_URL) {
    erros.push("DATABASE_URL não preenchida");
  } else {
    try {
      new URL(DATABASE_URL);
    } catch {
      erros.push("DATABASE_URL inválida");
    }
  }

  if (!SEED_EMAIL) erros.push("SEED_EMAIL não preenchido");
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(SEED_EMAIL)) {
    erros.push("SEED_EMAIL inválido");
  }

  if (!SEED_SENHA) erros.push("SEED_SENHA não preenchida");
  else if (SEED_SENHA.length < 8 || SEED_SENHA.length > 72) {
    erros.push("SEED_SENHA deve ter de 8 a 72 caracteres");
  }

  if (!SEED_NOME?.trim()) erros.push("SEED_NOME não preenchido");
  else if (SEED_NOME.trim().length > 30) {
    erros.push("SEED_NOME deve ter no máximo 30 caracteres");
  }

  return erros;
}

// Carrega e valida; em caso de erro mostra tudo o que falta e encerra
export function exigirAmbiente(arquivo) {
  try {
    carregarEnv(arquivo);
  } catch (error) {
    sair(error.message);
  }
  const erros = errosDoAmbiente();
  if (erros.length) {
    sair(`${arquivo} incompleto:\n  - ${erros.join("\n  - ")}`);
  }
}

// Para scripts que só precisam do banco (ex.: importação da tabela NCM)
export function exigirBanco(arquivo) {
  try {
    carregarEnv(arquivo);
  } catch (error) {
    sair(error.message);
  }
  const erro = errosDoAmbiente().find((e) => e.startsWith("DATABASE_URL"));
  if (erro) sair(`${arquivo}: ${erro}`);
}

export function sair(mensagem) {
  console.error(`\n✖ ${mensagem}\n`);
  process.exit(1);
}
