<template>
  <DialogOcorrenciasFdb />
  <div class="w-75 mx-auto mt-3">
    <v-card class="text-center position-relative">
      <BtnInfo />
      <v-card-title>Cadastro em lote</v-card-title>
      <v-card-item>
        <p>
          Suba uma base em excel e informe na primeira linha a(s) coluna(s) que
          será(ão) cadastrada(s).
        </p>
        <CadastrarFdb />
      </v-card-item>
      <InfoPayloadFdb />
    </v-card>
  </div>
</template>
<script setup lang="ts">
  const { apiTest, carregarRecursos } = useApiFDB();

  onMounted(async () => {
    if (await apiTest()) await carregarRecursos();
  });
</script>
