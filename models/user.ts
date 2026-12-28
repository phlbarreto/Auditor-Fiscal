import { query } from "~/infra/database";
import { NotFoundError, ValidationError } from "~/infra/errors";
import type { NewUser, RegisteredUser } from "~/interface/user";

// Violação de UNIQUE no Postgres
const UNIQUE_VIOLATION = "23505";

const create = async (userObjectValue: NewUser) => {
  const { email, name, hashedPassword } = userObjectValue;
  try {
    const result = await query(
      `INSERT INTO
          users (name, email, password)
      VALUES
          ($1, $2, $3)
      RETURNING id, name, email;`,
      [name, email, hashedPassword],
    );
    return result.rows[0];
  } catch (error) {
    if ((error as { code?: string })?.code === UNIQUE_VIOLATION) {
      throw new ValidationError({
        message: "Este email já está cadastrado.",
        action: "Utilize outro email para o cadastro.",
      });
    }
    throw error;
  }
};

const findOneByEmail = async (email: string): Promise<RegisteredUser> => {
  const user = await runSelectQuery(email);
  return user;

  async function runSelectQuery(email: string) {
    const result = await query(
      `SELECT 
          *
        FROM 
          users 
        WHERE 
          email = $1
        LIMIT
          1;`,
      [email],
    );

    if (result.rowCount === 0) {
      throw new NotFoundError({
        message: "O email informado não foi encontrado no sistema.",
        action: "Verifique se o email foi digitado corretamente.",
      });
    }

    return result.rows[0];
  }
};

const findOneById = async (id: string): Promise<RegisteredUser> => {
  const userFound = await runSelectQuery(id);
  return userFound;

  async function runSelectQuery(id: string) {
    const results = await query(
      `SELECT
        *
      FROM
        users
      WHERE
        id = $1
      LIMIT
        1;`,
      [id],
    );

    if (results.rowCount === 0) {
      throw new NotFoundError({
        message: "O id informado não foi encontrado no sistema.",
        action: "Verifique se o id está difitado corretamente.",
      });
    }

    return results.rows[0];
  }
};

const user = {
  create,
  findOneByEmail,
  findOneById,
};

export default user;
