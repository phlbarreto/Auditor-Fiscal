<template>
  <div class="mx-8 my-4">
    <Select v-model="recursoSelecionado" :items="itens" label="Selecione o recurso" />
  </div>
</template>
<script setup lang="ts">
  // Tabelas e colunas vêm da API Firebird (GET /recursos e /recursos/:recurso).
  const mainStore = useMainStore();
  const { recursos, recursoSelecionado, contrato } = storeToRefs(mainStore);
  const { carregarContrato, clearData } = useApiFDB();

  const itens = computed(() =>
    recursos.value.map((r) => ({ title: `${r.nome} (${r.recurso})`, value: r.recurso })),
  );

  watch(recursoSelecionado, async (recurso) => {
    clearData();
    contrato.value = undefined;
    if (recurso) await carregarContrato(recurso);
  });
</script>
