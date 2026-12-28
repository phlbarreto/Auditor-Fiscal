import { defineEventHandler } from "h3";
import type { AuthenticatedUser } from "~/interface/user";
import user from "~/models/user";
import { comErrosDeNegocio, usuarioLogado } from "../../utils/http";

// Usuário da sessão atual (o middleware auth já validou e renovou a sessão)
export default defineEventHandler(async (event): Promise<AuthenticatedUser> => {
  const { userId } = usuarioLogado(event);
  const usuario = await comErrosDeNegocio(() => user.findOneById(userId));
  return {
    id: usuario.id,
    name: usuario.name,
    email: usuario.email,
    features: usuario.features ?? [],
  };
});
