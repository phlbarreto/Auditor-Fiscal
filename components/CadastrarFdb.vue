<template>
  <SeletorRecursoFdb />

  <div class="mx-8 my-4" v-if="contrato">
    <FileInputExcelFdb @on-click="onClick" />

    <div class="my-4 text-gray-300">
      <p>
        A planilha precisa da coluna <strong>{{ contrato.chave }}</strong>. Códigos que já
        existem no banco ou que se repetem na planilha são recusados, e nada é gravado.
      </p>
      <p v-if="padroes">Preenchidos automaticamente quando vierem vazios: {{ padroes }}.</p>
    </div>
  </div>
</template>
<script setup lang="ts">
  const { validColumnsFDB } = useRecurso();
  const { apiTest, processar } = useApiFDB();
  const mainStore = useMainStore();
  const { contrato } = storeToRefs(mainStore);

  const padroes = computed(
    () =>
      contrato.value?.colunas
        .filter((c) => c.padraoNoCadastro)
        .map((c) => `${c.nome} (${c.padraoNoCadastro})`)
        .join(", ") ?? "",
  );

  const onClick = async () => {
    if (!validColumnsFDB()) return;
    if (!(await apiTest(false))) return;
    await processar("inserir");
  };
</script>
