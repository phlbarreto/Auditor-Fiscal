export const useRecurso = () => {
  const { $toast } = useNuxtApp();

  const mainStore = useMainStore();
  const { colunasBanco, payloadFDB, recursoSelecionado, contrato } = storeToRefs(mainStore);

  // Confere o cabeçalho da planilha contra o contrato da tabela (GET /recursos/:recurso).
  // A API confere de novo; aqui é só para avisar já no carregamento do arquivo.
  const invalidColumns = (colunas: string[]) => {
    if (colunas.some((col) => !isNaN(Number(col)))) {
      $toast.error("Colunas do banco de dados deve ser informada na primeira linha do excel");
      return true;
    }

    const aceitas = new Set(contrato.value?.colunas.map((c) => c.nome) ?? []);
    const invalidas = colunas.filter((col) => !aceitas.has(col.toUpperCase()));
    if (invalidas.length) {
      $toast.error(
        `Coluna(s) ${invalidas.join(", ")} não existe(m) na tabela ${contrato.value?.nome ?? ""} ou não pode(m) ser gravada(s). Verifique e importe novamente!`,
      );
      return true;
    }
    return false;
  };

  const validColumnsFDB = () => {
    if (!recursoSelecionado.value) {
      $toast.error("É necessário informar a tabela alvo!");
      return false;
    }

    if (!colunasBanco.value.length || !payloadFDB.value.length) {
      $toast.error("É necessário informar uma base em excel");
      return false;
    }

    return true;
  };

  return { invalidColumns, validColumnsFDB };
};
