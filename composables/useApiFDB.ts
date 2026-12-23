import type { ContratoFdb, ModoFdb, OcorrenciasFdb, RecursoFdb, ValidacaoFdb } from "~/interface/recurso";

// API Firebird (api-fdb), contrato 3.0: a planilha inteira vai numa requisição e é gravada
// numa única transação. Antes de gravar, a simulação (/validar) mostra erros e avisos.
export const useApiFDB = () => {
  const { $toast } = useNuxtApp();

  const mainStore = useMainStore();
  const {
    loading,
    infoApiFdbDialog,
    baseExcelFile,
    colunasBanco,
    payloadFDB,
    apiFdbOnline,
    recursos,
    recursoSelecionado,
    contrato,
    ocorrencias,
    dialogOcorrencias,
  } = storeToRefs(mainStore);

  const apiTest = async (exibeToastSucesso = true) => {
    try {
      loading.value = true;
      const response = await $fetch<{
        status: boolean;
        message: string;
        version: string;
      }>(ROUTES.apiFDB.status);

      if (!response.status) {
        $toast.error(response.message);
        return false;
      }

      if (!response.version || response.version !== apiFdbCurrentVersion) {
        $toast.warning(
          "API Firebird desatualizada.\nEntre em contato com o administrador do sistema.",
        );
        return false;
      }

      exibeToastSucesso ? $toast.success(response.message) : "";
      apiFdbOnline.value = true;
      return true;
    } catch (error: any) {
      if (error.name === "FetchError") {
        $toast.error("Sem comunicação com a API");
        infoApiFdbDialog.value = true;
        apiFdbOnline.value = false;
        return false;
      }
      console.log("Erro desconhecido: ", error);
      return false;
    } finally {
      loading.value = false;
    }
  };

  const carregarRecursos = async () => {
    try {
      const resposta = await $fetch<{ recursos: RecursoFdb[] }>(ROUTES.apiFDB.recursos);
      recursos.value = resposta.recursos;
    } catch (error) {
      tratarErro(error);
    }
  };

  const carregarContrato = async (recurso: string) => {
    try {
      contrato.value = await $fetch<ContratoFdb>(`${ROUTES.apiFDB.recursos}/${recurso}`);
    } catch (error) {
      contrato.value = undefined;
      tratarErro(error);
    }
  };

  const corpo = () => ({ colunas: colunasBanco.value, linhas: payloadFDB.value });

  function mostrarOcorrencias(titulo: string, dados: OcorrenciasFdb, confirmar?: ModoFdb) {
    ocorrencias.value = {
      titulo,
      erros: dados.erros ?? [],
      totalErros: dados.totalErros ?? dados.erros?.length ?? 0,
      avisos: dados.avisos ?? [],
      totalAvisos: dados.totalAvisos ?? dados.avisos?.length ?? 0,
      confirmar,
    };
    dialogOcorrencias.value = true;
  }

  function tratarErro(error: any) {
    const dados = error?.data;
    if (dados?.erros) {
      if (dados.contexto) console.error("Contexto: ", dados.contexto);
      mostrarOcorrencias(dados.message ?? "Nada foi gravado", dados);
      return;
    }
    if (error?.name === "FetchError" && !error.response) {
      $toast.error("Sem comunicação com a API");
      infoApiFdbDialog.value = true;
      apiFdbOnline.value = false;
      return;
    }
    $toast.error(dados?.message ?? "Erro inesperado na comunicação com a API Firebird.");
  }

  async function gravar(modo: ModoFdb) {
    const nome = contrato.value?.nome ?? "registros";
    const resposta = await $fetch<{ inseridos?: number; alterados?: number; naoEncontrados?: number }>(
      `${ROUTES.apiFDB.recursos}/${recursoSelecionado.value}`,
      { method: modo === "inserir" ? "POST" : "PATCH", body: corpo() },
    );
    if (modo === "inserir") {
      $toast.success(`Total de ${resposta.inseridos} ${nome} cadastrados!`);
    } else {
      const ignorados = resposta.naoEncontrados ? ` (${resposta.naoEncontrados} código(s) não encontrado(s))` : "";
      $toast.success(`Total de ${resposta.alterados} ${nome} atualizados!${ignorados}`);
    }
    clearData();
  }

  // Simula; sem erros nem avisos, grava. Com avisos, pede confirmação no diálogo.
  const processar = async (modo: ModoFdb) => {
    if (!recursoSelecionado.value) return;
    loading.value = true;
    try {
      const validacao = await $fetch<ValidacaoFdb>(
        `${ROUTES.apiFDB.recursos}/${recursoSelecionado.value}/validar`,
        { method: "POST", body: { modo, ...corpo() } },
      );
      if (!validacao.valido) {
        mostrarOcorrencias("A planilha tem erros; nada foi gravado", validacao);
        return;
      }
      if (validacao.totalAvisos) {
        mostrarOcorrencias("Confira os avisos antes de gravar", validacao, modo);
        return;
      }
      await gravar(modo);
    } catch (error) {
      tratarErro(error);
    } finally {
      loading.value = false;
    }
  };

  const confirmarGravacao = async () => {
    const modo = ocorrencias.value?.confirmar;
    dialogOcorrencias.value = false;
    if (!modo) return;
    loading.value = true;
    try {
      await gravar(modo);
    } catch (error) {
      tratarErro(error);
    } finally {
      loading.value = false;
    }
  };

  function clearData() {
    baseExcelFile.value = undefined;
    colunasBanco.value = [];
    payloadFDB.value = [];
  }

  return { apiTest, carregarRecursos, carregarContrato, processar, confirmarGravacao, clearData };
};
