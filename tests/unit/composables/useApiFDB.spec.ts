import { mountSuspended } from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import DialogOcorrenciasFdb from "~/components/Dialog/OcorrenciasFdb.vue";

// A API Firebird fica em http://localhost:2610 (fora do Nuxt): o $fetch global é trocado.
const fetchMock = vi.fn();

const CONTRATO = {
  recurso: "DSIAF006",
  nome: "produtos",
  chave: "PRO_COD",
  colunas: [
    { nome: "PRO_COD", tipo: "inteiro", obrigatoria: true, chave: true },
    { nome: "PRO_ST2", tipo: "texto", tamanho: 3, obrigatoria: false, chave: false },
  ],
};

const validacao = (extra: object) => ({
  valido: true,
  modo: "atualizar",
  linhas: 2,
  alterar: 2,
  erros: [],
  totalErros: 0,
  avisos: [],
  totalAvisos: 0,
  ...extra,
});

function prepararStore() {
  const store = useMainStore();
  store.recursoSelecionado = "DSIAF006";
  store.contrato = CONTRATO as any;
  store.colunasBanco = ["PRO_COD", "PRO_ST2"];
  store.payloadFDB = [
    { PRO_COD: 1, PRO_ST2: 60 },
    { PRO_COD: 2, PRO_ST2: 0 },
  ];
  store.dialogOcorrencias = false;
  store.ocorrencias = undefined;
  return store;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("$fetch", fetchMock);
});

afterAll(() => vi.unstubAllGlobals());

describe("useApiFDB.processar", () => {
  test("simula e, sem erros nem avisos, grava a planilha inteira numa requisição", async () => {
    const store = prepararStore();
    fetchMock
      .mockResolvedValueOnce(validacao({}))
      .mockResolvedValueOnce({ total: 2, alterados: 2, naoEncontrados: 0, avisos: [], totalAvisos: 0 });

    await useApiFDB().processar("atualizar");

    expect(fetchMock).toHaveBeenNthCalledWith(1, "http://localhost:2610/recursos/DSIAF006/validar", {
      method: "POST",
      body: { modo: "atualizar", colunas: ["PRO_COD", "PRO_ST2"], linhas: [{ PRO_COD: 1, PRO_ST2: 60 }, { PRO_COD: 2, PRO_ST2: 0 }] },
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "http://localhost:2610/recursos/DSIAF006", {
      method: "PATCH",
      body: { colunas: ["PRO_COD", "PRO_ST2"], linhas: [{ PRO_COD: 1, PRO_ST2: 60 }, { PRO_COD: 2, PRO_ST2: 0 }] },
    });
    expect(store.payloadFDB).toEqual([]);
    expect(store.dialogOcorrencias).toBe(false);
  });

  test("simulação com erros: mostra o diálogo e não grava", async () => {
    const store = prepararStore();
    const erro = { linha: 3, coluna: "PRO_ST2", valor: "ABCD", motivo: "tem 4 caracteres; o máximo da coluna é 3" };
    fetchMock.mockResolvedValueOnce(validacao({ valido: false, erros: [erro], totalErros: 1 }));

    await useApiFDB().processar("atualizar");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.dialogOcorrencias).toBe(true);
    expect(store.ocorrencias).toMatchObject({ titulo: "A planilha tem erros; nada foi gravado", erros: [erro], confirmar: undefined });
    expect(store.payloadFDB).toHaveLength(2); // planilha continua carregada para corrigir
  });

  test("simulação com avisos: pede confirmação e só grava ao confirmar", async () => {
    const store = prepararStore();
    const aviso = { linha: 3, coluna: "PRO_COD", valor: 2, motivo: "não existe no banco: a linha não altera nada" };
    fetchMock
      .mockResolvedValueOnce(validacao({ alterar: 1, avisos: [aviso], totalAvisos: 1 }))
      .mockResolvedValueOnce({ total: 2, alterados: 1, naoEncontrados: 1, avisos: [aviso], totalAvisos: 1 });

    const api = useApiFDB();
    await api.processar("atualizar");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.ocorrencias).toMatchObject({ confirmar: "atualizar", avisos: [aviso] });

    await api.confirmarGravacao();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].method).toBe("PATCH");
    expect(store.dialogOcorrencias).toBe(false);
  });

  test("gravação recusada pela API (422/500): mostra os erros devolvidos", async () => {
    const store = prepararStore();
    fetchMock.mockResolvedValueOnce(validacao({ modo: "inserir", inserir: 2 })).mockRejectedValueOnce(
      Object.assign(new Error("422"), {
        name: "FetchError",
        response: {},
        data: {
          message: "A planilha tem 1 erro(s); nada foi gravado.",
          erros: [{ linha: 2, coluna: "PRO_COD", valor: 1, motivo: "já existe no banco" }],
          totalErros: 1,
          avisos: [],
          totalAvisos: 0,
        },
      }),
    );

    await useApiFDB().processar("inserir");

    expect(fetchMock.mock.calls[1][1].method).toBe("POST");
    expect(store.ocorrencias).toMatchObject({
      titulo: "A planilha tem 1 erro(s); nada foi gravado.",
      erros: [{ motivo: "já existe no banco" }],
    });
  });
});

describe("modos da Fase 3", () => {
  test("inserir ou atualizar usa PUT e envia o e-mail do usuário para a auditoria", async () => {
    prepararStore();
    useUserStore().user = { id: "1", name: "Fiscal", email: "fiscal@empresa.com", features: ["fiscal"] };
    fetchMock
      .mockResolvedValueOnce(validacao({ modo: "inserirOuAtualizar", inserir: 1, alterar: 1 }))
      .mockResolvedValueOnce({ total: 2, inseridos: 1, alterados: 1, auditoria: "a.json", avisos: [], totalAvisos: 0 });

    await useApiFDB().processar("inserirOuAtualizar");

    expect(fetchMock.mock.calls[0][1].body).toMatchObject({ modo: "inserirOuAtualizar", usuario: "fiscal@empresa.com" });
    expect(fetchMock.mock.calls[1][0]).toBe("http://localhost:2610/recursos/DSIAF006");
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "PUT", body: { usuario: "fiscal@empresa.com" } });
    useUserStore().user = undefined;
  });

  test("substituir sempre pede confirmação, mostrando quantos serão apagados", async () => {
    const store = prepararStore();
    fetchMock
      .mockResolvedValueOnce(validacao({ modo: "substituir", inserir: 2, removerAtuais: 6552 }))
      .mockResolvedValueOnce({ total: 2, inseridos: 2, alterados: 0, removidos: 6552, backup: "x.fbk", auditoria: "a.json", avisos: [], totalAvisos: 0 });

    const api = useApiFDB();
    await api.processar("substituir");

    expect(fetchMock).toHaveBeenCalledTimes(1); // sem avisos, mas não grava sem confirmar
    expect(store.ocorrencias).toMatchObject({
      titulo: "Substituir todos os produtos?",
      confirmar: "substituir",
      rotuloConfirmar: "Apagar e substituir",
    });
    expect(store.ocorrencias?.descricao).toContain("Os 6552 produtos atuais serão apagados");

    await api.confirmarGravacao();
    expect(fetchMock.mock.calls[1][0]).toBe("http://localhost:2610/recursos/DSIAF006/substituir");
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "POST", body: { confirmarSubstituicao: true } });
  });
});

describe("useRecurso.invalidColumns", () => {
  test("confere o cabeçalho contra o contrato da API", () => {
    prepararStore();
    const { invalidColumns } = useRecurso();
    expect(invalidColumns(["PRO_COD", "pro_st2"])).toBe(false);
    expect(invalidColumns(["PRO_COD", "PRO_FOTO"])).toBe(true);
  });
});

describe("DialogOcorrenciasFdb", () => {
  test("lista erros e avisos por linha e coluna; com avisos, oferece gravar mesmo assim", async () => {
    const store = prepararStore();
    store.ocorrencias = {
      titulo: "Confira os avisos antes de gravar",
      erros: [],
      totalErros: 0,
      avisos: [{ linha: 3, coluna: "PRO_COD", valor: 2, motivo: "não existe no banco: a linha não altera nada" }],
      totalAvisos: 1,
      confirmar: "atualizar",
    };
    store.dialogOcorrencias = true;

    // o v-dialog precisa de visualViewport, que o happy-dom não tem: renderiza só o conteúdo
    const dialogo = await mountSuspended(DialogOcorrenciasFdb, {
      global: { stubs: { VDialog: { template: "<div><slot /></div>" } } },
    });
    await flushPromises();

    const texto = dialogo.text();
    expect(texto).toContain("0 erro(s) · 1 aviso(s)");
    expect(texto).toContain("não existe no banco: a linha não altera nada");
    expect(texto).toContain("Gravar mesmo assim");
  });
});
