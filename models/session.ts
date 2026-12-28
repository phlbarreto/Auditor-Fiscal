import crypto from "node:crypto";
import { query } from "~/infra/database";
import { UnauthorizedError } from "~/infra/errors";

// Sessão expira após 12h sem uso. Cada requisição autenticada empurra a
// expiração para mais 12h, mas só grava no banco se a última renovação tiver
// mais de 1 minuto (evita uma escrita por requisição)
const EXPIRATION_IN_MILLISECONDS = 60 * 60 * 12 * 1000; // 12 horas
const INATIVIDADE = "12 hours";
const INTERVALO_RENOVACAO = "1 minute";

export interface SessaoValida {
  id: string;
  user_id: string;
  features: string[];
  expires_at: Date;
  renovada: boolean;
}

// Valida o token e renova a sessão numa única query. Devolve a sessão, as
// permissões (features) do usuário e se a expiração foi renovada agora
async function findOneValidAndRenew(sessionToken: string): Promise<SessaoValida> {
  const results = await query(
    `
      WITH sessao AS (
        SELECT s.id, s.user_id, s.expires_at, s.updated_at, u.features
        FROM sessions s
        INNER JOIN users u ON u.id = s.user_id
        WHERE s.token = $1 AND s.expires_at > NOW()
        LIMIT 1
      ), renovada AS (
        UPDATE sessions
        SET expires_at = NOW() + interval '${INATIVIDADE}', updated_at = NOW()
        WHERE id IN (
          SELECT id FROM sessao WHERE updated_at < NOW() - interval '${INTERVALO_RENOVACAO}'
        )
        RETURNING id, expires_at
      )
      SELECT
        sessao.id,
        sessao.user_id,
        sessao.features,
        coalesce(renovada.expires_at, sessao.expires_at) AS expires_at,
        renovada.id IS NOT NULL AS renovada
      FROM sessao
      LEFT JOIN renovada ON renovada.id = sessao.id
    `,
    [sessionToken],
  );

  if (results.rowCount === 0) {
    throw new UnauthorizedError({
      message: "Usuário não possui sessão ativa.",
      action: "Verifique se este usuário está logado e tente novamente.",
    });
  }

  return results.rows[0];
}

async function create(userId: string) {
  const token = crypto.randomBytes(48).toString("hex");
  const expiresAt = new Date(Date.now() + EXPIRATION_IN_MILLISECONDS);

  const results = await query(
    `
      INSERT INTO
        sessions (token, user_id, expires_at)
      VALUES
        ($1, $2, $3)
      RETURNING
        *
    `,
    [token, userId, expiresAt],
  );

  return results.rows[0];
}

// Encerra a sessão pelo token (logout). Token inexistente ou já expirado não
// é erro: o logout é idempotente
async function expireByToken(sessionToken: string) {
  await query(
    `
      UPDATE
        sessions
      SET
        expires_at = NOW() - interval '1 second',
        updated_at = NOW()
      WHERE
        token = $1
        AND expires_at > NOW()
    `,
    [sessionToken],
  );
}

const session = {
  create,
  findOneValidAndRenew,
  expireByToken,
  EXPIRATION_IN_MILLISECONDS,
};

export default session;
