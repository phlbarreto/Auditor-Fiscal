export const useLogin = () => {
  const mainStore = useMainStore();
  const { loading } = storeToRefs(mainStore);
  const userStore = useUserStore();
  const { fetchUserData } = useUser();
  const { $toast } = useNuxtApp();

  // Depois do login vai para `redirect` (só caminhos internos)
  const login = async (email: string, password: string, redirect?: unknown) => {
    loading.value = true;
    try {
      await $fetch(ROUTES.api.login, {
        method: "POST",
        body: { email, password },
      });
      await fetchUserData();
      await navigateTo(redirectSeguro(redirect));
    } catch (error: any) {
      if ([401, 403].includes(error.status)) {
        $toast.error("Erro ao realizar o login, credenciais inválidas!");
      } else if (error.status === 400) {
        $toast.error("Preencha o email e a senha.");
      } else {
        $toast.error("Não foi possível entrar agora, tente novamente mais tarde.");
      }
    } finally {
      loading.value = false;
    }
  };

  const logout = async () => {
    try {
      await $fetch(ROUTES.api.logout, { method: "DELETE" });
      userStore.limpar();
      await navigateTo("/");
    } catch {
      $toast.error("Ocorreu um erro ao tentar sair, tente novamente mais tarde.");
    }
  };

  return { login, logout };
};
