<template>
  <SeletorRecursoFdb />

  <div class="mx-8 my-4" v-if="contrato">
    <FileInputExcelFdb @on-click="onClick" />

    <p class="my-4 text-gray-300">
      A planilha precisa da coluna <strong>{{ contrato.chave }}</strong> para localizar os
      registros. Códigos que não existem no banco aparecem como aviso e não alteram nada.
    </p>
  </div>
</template>
<script setup lang="ts">
  const mainStore = useMainStore();
  const { contrato } = storeToRefs(mainStore);
  const { validColumnsFDB } = useRecurso();
  const { apiTest, processar } = useApiFDB();

  const onClick = async () => {
    if (!validColumnsFDB()) return;
    if (!(await apiTest(false))) return;
    await processar("atualizar");
  };
</script>
