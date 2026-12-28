import { defineStore } from "pinia";
import type { AuthenticatedUser } from "~/interface/user";

export const useUserStore = defineStore("user", () => {
  const user = ref<AuthenticatedUser>();
  // Momento (ms) da última validação da sessão com a API; 0 = nunca
  const validadoEm = ref(0);

  const temPermissao = (permissao: string) =>
    !!user.value?.features?.includes(permissao);

  function limpar() {
    user.value = undefined;
    validadoEm.value = 0;
  }

  return { user, validadoEm, temPermissao, limpar };
});
