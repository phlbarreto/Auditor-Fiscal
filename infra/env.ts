// DATABASE_URL é a única variável de conexão: o app lê daqui e o CLI do
// node-pg-migrate usa a mesma por padrão (--database-url-var DATABASE_URL)
export function loadEnv() {
  const DATABASE_URL = process.env.DATABASE_URL;
  if (!DATABASE_URL) {
    throw new Error("DATABASE_URL não definida: configure o .env (veja .env.example)");
  }

  return {
    DATABASE_URL,
  };
}
