import { defineStore } from "pinia";
import type { ContratoFdb, ModoFdb, OcorrenciasFdb, RecursoFdb } from "~/interface/recurso";

// Ocorrências mostradas no diálogo depois da simulação ou de uma gravação recusada
export interface PainelOcorrencias extends OcorrenciasFdb {
  titulo: string;
  // simulação sem erros mas com avisos (ou substituição): o usuário pode confirmar a gravação
  confirmar?: ModoFdb;
  rotuloConfirmar?: string;
  // texto extra acima da tabela (ex.: o que a substituição vai apagar)
  descricao?: string;
}

export const useMainStore = defineStore("main", () => {
  const loading = ref(false);
  const loadingSpinner = ref(true);
  const infoApiFdbDialog = ref(false);
  const baseExcelFile = ref<File>();
  const colunasBanco = ref<string[]>([]);
  const payloadFDB = ref<any[]>([]);
  const apiFdbOnline = ref(false);

  // Contrato 3.0: tabelas e colunas vêm da API Firebird
  const recursos = ref<RecursoFdb[]>([]);
  const recursoSelecionado = ref<string>();
  const contrato = ref<ContratoFdb>();
  const ocorrencias = ref<PainelOcorrencias>();
  const dialogOcorrencias = ref(false);

  return {
    loading,
    loadingSpinner,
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
  };
});
