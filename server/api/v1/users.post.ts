import { defineEventHandler, readBody, setResponseStatus } from "h3";
import { hashPass } from "~/models/password";
import user from "~/models/user";
import { PERMISSOES } from "~/utils/constants";
import { novoUsuarioSchema } from "../../schemas/usuario";
import { comErrosDeNegocio, exigirPermissao, validar } from "../../utils/http";

// Cadastro de usuário: só quem tem a permissão adm_site
export default defineEventHandler(async (event) => {
  exigirPermissao(event, PERMISSOES.admSite);
  const { name, email, password } = validar(
    novoUsuarioSchema,
    await readBody(event),
  );

  const novoUsuario = await comErrosDeNegocio(async () => {
    const hashedPassword = await hashPass(password);
    return user.create({ name, email, hashedPassword });
  });

  setResponseStatus(event, 201);
  return novoUsuario;
});
