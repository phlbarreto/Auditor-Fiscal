// "Manter conectado": as ferramentas de Excel/XML rodam só no navegador, sem
// chamar a API, e a sessão expira com 12h sem uso. Enquanto a aba está
// visível e há usuário logado, revalida a cada 10 min (o que renova a
// sessão). Ao voltar para a aba, revalida se passou do intervalo normal.
export default defineNuxtPlugin(() => {
  const userStore = useUserStore();
  const { fetchUserData } = useUser();
  const router = useRouter();

  async function revalidar() {
    if (!userStore.user) return;
    const resultado = await fetchUserData({ silencioso: true });
    if (resultado === "invalida") {
      await navigateTo({
        path: "/",
        query: {
          redirect: router.currentRoute.value.fullPath,
          sessao: "expirada",
        },
      });
    }
  }

  setInterval(() => {
    if (document.visibilityState === "visible") revalidar();
  }, INTERVALO_MANTER_SESSAO_MS);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const precisa = precisaRevalidar({
      temUsuario: !!userStore.user,
      validadoEm: userStore.validadoEm,
    });
    if (precisa) revalidar();
  });
});
