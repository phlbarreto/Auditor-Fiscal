import type { AuthenticatedUser } from "~/interface/user";
import type { ResultadoSessao } from "~/utils/navegacao";

export const useUser = () => {
  const userStore = useUserStore();
  const { user, validadoEm } = storeToRefs(userStore);
  const mainStore = useMainStore();
  const { loadingSpinner } = storeToRefs(mainStore);
  // No SSR repassa o cookie da requisição original para a API
  const requestFetch = useRequestFetch();

  // Valida a sessão e carrega o usuário. Só 401 desloga
  const fetchUserData = async ({ silencioso = false } = {}): Promise<ResultadoSessao> => {
    if (!silencioso) loadingSpinner.value = true;
    try {
      user.value = await requestFetch<AuthenticatedUser>(ROUTES.api.fetchUser);
      validadoEm.value = Date.now();
      return "ok";
    } catch (error: any) {
      if ((error?.statusCode ?? error?.status) === 401) {
        userStore.limpar();
        return "invalida";
      }
      return "indisponivel";
    } finally {
      loadingSpinner.value = false;
    }
  };

  // Revalida só quando precisa (sem usuário ou validação com mais de 5 min)
  const garantirSessao = async (): Promise<ResultadoSessao> => {
    const precisa = precisaRevalidar({
      temUsuario: !!user.value,
      validadoEm: validadoEm.value,
    });
    return precisa ? fetchUserData() : "ok";
  };

  return { fetchUserData, garantirSessao };
};
