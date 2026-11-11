import { mountSuspended } from "@nuxt/test-utils/runtime";
import Index from "~/pages/index.vue";

const usuario = (features: string[]) => ({
  id: "u1",
  name: "Pedro",
  email: "p@ex.com",
  features,
});

beforeEach(() => {
  useUserStore().limpar();
});

describe("Home (/)", () => {
  test("Deslogado mostra a apresentação e o formulário de login", async () => {
    const pagina = await mountSuspended(Index);
    const texto = pagina.text();
    expect(texto).toContain("Entrar");
    expect(texto).toContain("Corrigir ICMS");
    expect(pagina.find("form").exists()).toBe(true);
    expect(pagina.find("input[type=password]").exists()).toBe(true);
  });

  test("Deslogado com sessão expirada mostra o aviso", async () => {
    const pagina = await mountSuspended(Index, {
      route: "/?sessao=expirada",
    });
    expect(pagina.text()).toContain("Sua sessão expirou");
  });

  test("Logado com permissão fiscal mostra as ferramentas fiscais e o Siafw", async () => {
    useUserStore().user = usuario(["fiscal"]);
    const pagina = await mountSuspended(Index);
    const texto = pagina.text();
    expect(pagina.find("form").exists()).toBe(false);
    expect(texto).toContain("Corrigir NCM");
    expect(texto).toContain("Automação para o Siafw");
  });

  test("Logado sem permissão fiscal não mostra as ferramentas fiscais", async () => {
    useUserStore().user = usuario([]);
    const pagina = await mountSuspended(Index);
    const texto = pagina.text();
    expect(pagina.find("form").exists()).toBe(false);
    expect(texto).not.toContain("Corrigir NCM");
    expect(texto).toContain("Automação para o Siafw");
  });
});
