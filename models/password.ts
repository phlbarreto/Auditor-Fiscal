import { genSalt, hash, compare } from "bcrypt";
export const hashPass = async (password: string): Promise<string> => {
  const saltRounds = 10;
  const salt = await genSalt(saltRounds);
  const hashedPassword = await hash(password, salt);
  return hashedPassword;
};

export const comparePassword = async (
  providedPassword: string,
  storedPassword: string,
): Promise<boolean> => {
  return await compare(providedPassword, storedPassword);
};
