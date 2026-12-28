<template>
  <v-dialog v-model="dialogOcorrencias" max-width="960px" scrollable>
    <v-card v-if="ocorrencias" class="pa-4">
      <BtnClose @on-click="dialogOcorrencias = false" />
      <v-card-title class="text-wrap pr-12">{{ ocorrencias.titulo }}</v-card-title>
      <v-card-subtitle>
        {{ ocorrencias.totalErros }} erro(s) · {{ ocorrencias.totalAvisos }} aviso(s)
        <span v-if="omitidos"> · mostrando os primeiros de cada</span>
      </v-card-subtitle>
      <v-card-text>
        <p v-if="ocorrencias.descricao" class="mb-4">{{ ocorrencias.descricao }}</p>
        <v-table v-if="linhas.length" density="compact">
          <thead>
            <tr>
              <th>Tipo</th>
              <th>Linha</th>
              <th>Coluna</th>
              <th>Valor</th>
              <th>Motivo</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(o, i) in linhas"
              :key="i"
              :class="o.tipo === 'erro' ? 'text-red-400' : 'text-amber-400'">
              <td>{{ o.tipo === "erro" ? "Erro" : "Aviso" }}</td>
              <td>{{ o.linha ?? "—" }}</td>
              <td>{{ o.coluna ?? "—" }}</td>
              <td>{{ formatar(o.valor) }}</td>
              <td>{{ o.motivo }}</td>
            </tr>
          </tbody>
        </v-table>
      </v-card-text>
      <v-card-actions>
        <v-btn
          v-if="ocorrencias.confirmar && !ocorrencias.totalErros"
          :color="ocorrencias.confirmar === 'substituir' ? 'error' : 'primary'"
          variant="flat"
          @click="confirmarGravacao">
          {{ ocorrencias.rotuloConfirmar ?? "Gravar mesmo assim" }}
        </v-btn>
        <v-spacer />
        <v-btn variant="tonal" @click="dialogOcorrencias = false">Fechar</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
<script setup lang="ts">
  // Erros e avisos da API Firebird por linha e coluna da planilha.
  const mainStore = useMainStore();
  const { ocorrencias, dialogOcorrencias } = storeToRefs(mainStore);
  const { confirmarGravacao } = useApiFDB();

  const linhas = computed(() => [
    ...(ocorrencias.value?.erros ?? []).map((o) => ({ ...o, tipo: "erro" as const })),
    ...(ocorrencias.value?.avisos ?? []).map((o) => ({ ...o, tipo: "aviso" as const })),
  ]);

  const omitidos = computed(
    () =>
      !!ocorrencias.value &&
      (ocorrencias.value.totalErros > ocorrencias.value.erros.length ||
        ocorrencias.value.totalAvisos > ocorrencias.value.avisos.length),
  );

  const formatar = (valor: unknown) =>
    valor === undefined || valor === null ? "—" : typeof valor === "string" ? valor : JSON.stringify(valor);
</script>
