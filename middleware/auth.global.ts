// Toda página exige login, exceto as marcadas com definePageMeta({ publica: true }).
// Página com `permissao` exige ao menos uma delas (users.features).
// A sessão é revalidada só quando precisa (sem usuário ou última validação
// com mais de 5 min); só 401 desloga. Com a API fora do ar, quem já está
// logado continua (com aviso) e, sem usuário, aparece a página de erro.
// As regras ficam em utils/navegacao.ts (decidirNavegacao).
export default defineNuxtRouteMiddleware(async (to) => {
  // Antes do await: depois dele o contexto do Nuxt pode não estar disponível
  const nuxtApp = useNuxtApp();
  const userStore = useUserStore();
  const { garantirSessao } = useUser();

  const estavaLogado = !!userStore.user;
  const resultado = await garantirSessao();

  if (resultado === "indisponivel" && userStore.user && import.meta.client) {
    nuxtApp.$toast.warning("Sem comunicação com o servidor. Tente novamente em instantes.");
  }

  const decisao = decidirNavegacao({
    publica: !!to.meta.publica,
    permissoes: to.meta.permissao,
    usuario: userStore.user,
    resultado,
    estavaLogado,
    destino: to.fullPath,
  });

  if (decisao.tipo === "redirecionar") {
    return navigateTo({ path: decisao.path, query: decisao.query });
  }
  if (decisao.tipo === "erro") {
    return abortNavigation(
      createError({
        statusCode: decisao.statusCode,
        message: "Sem comunicação com o servidor. Tente novamente em instantes.",
        fatal: true,
      }),
    );
  }
});
