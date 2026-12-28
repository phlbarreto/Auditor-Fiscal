import type { ContratoFdb, GravacaoFdb, ModoFdb, OcorrenciasFdb, RecursoFdb, ValidacaoFdb } from "~/interface/recurso";

// Rota e método de cada modo de gravação (contrato 3.0 da API Firebird)
const GRAVACAO: Record<ModoFdb, { metodo: "POST" | "PATCH" | "PUT"; sufixo: string }> = {
  inserir: { metodo: "POST", sufixo: "" },
  atualizar: { metodo: "PATCH", sufixo: "" },
  inserirOuAtualizar: { metodo: "PUT", sufixo: "" },
  substituir: { metodo: "POST", sufixo: "/substituir" },
};

// API Firebird (api-fdb), contrato 3.0: a planilha inteira vai numa requisição e é gravada
// numa única transação. Antes de gravar, a simulação (/validar) mostra erros e avisos.
export const useApiFDB = () => {
  const { $toast } = useNuxtApp();

  const userStore = useUserStore();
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

  // usuario: e-mail de quem está logado, para o registro de auditoria da API
  const corpo = () => ({
    colunas: colunasBanco.value,
    linhas: payloadFDB.value,
    ...(userStore.user?.email ? { usuario: userStore.user.email } : {}),
  });

  type Confirmacao = { modo: ModoFdb; rotulo?: string; descricao?: string };

  function mostrarOcorrencias(titulo: string, dados: OcorrenciasFdb, confirmacao?: Confirmacao) {
    ocorrencias.value = {
      titulo,
      erros: dados.erros ?? [],
      totalErros: dados.totalErros ?? dados.erros?.length ?? 0,
      avisos: dados.avisos ?? [],
      totalAvisos: dados.totalAvisos ?? dados.avisos?.length ?? 0,
      confirmar: confirmacao?.modo,
      rotuloConfirmar: confirmacao?.rotulo,
      descricao: confirmacao?.descricao,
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
    const { metodo, sufixo } = GRAVACAO[modo];
    const resposta = await $fetch<GravacaoFdb>(`${ROUTES.apiFDB.recursos}/${recursoSelecionado.value}${sufixo}`, {
      method: metodo,
      body: { ...corpo(), ...(modo === "substituir" ? { confirmarSubstituicao: true } : {}) },
    });
    const mensagens: Record<ModoFdb, string> = {
      inserir: `Total de ${resposta.inseridos} ${nome} cadastrados!`,
      atualizar:
        `Total de ${resposta.alterados} ${nome} atualizados!` +
        (resposta.naoEncontrados ? ` (${resposta.naoEncontrados} código(s) não encontrado(s))` : ""),
      inserirOuAtualizar: `${resposta.inseridos} ${nome} cadastrados e ${resposta.alterados} atualizados!`,
      substituir: `${resposta.removidos} ${nome} apagados e ${resposta.inseridos} cadastrados!`,
    };
    $toast.success(mensagens[modo]);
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
      // Substituir apaga a tabela inteira: sempre pede confirmação, mesmo sem avisos.
      if (modo === "substituir") {
        const nome = contrato.value?.nome ?? "registros";
        mostrarOcorrencias(`Substituir todos os ${nome}?`, validacao, {
          modo,
          rotulo: "Apagar e substituir",
          descricao:
            `Os ${validacao.removerAtuais ?? 0} ${nome} atuais serão apagados e substituídos pelas ` +
            `${validacao.inserir ?? 0} linhas da planilha, de uma vez só. Antes, a API faz um backup do banco ` +
            `(quando há gbak na máquina) e guarda as linhas apagadas no registro de auditoria.`,
        });
        return;
      }
      if (validacao.totalAvisos) {
        mostrarOcorrencias("Confira os avisos antes de gravar", validacao, { modo });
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
