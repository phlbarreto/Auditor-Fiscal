<template>
  <SeletorRecursoFdb />

  <div class="mx-8 my-4" v-if="contrato">
    <v-radio-group v-model="modo" density="compact" class="text-left" hide-details>
      <v-radio value="inserir" label="Só cadastrar novos (código que já existe é erro)" />
      <v-radio value="inserirOuAtualizar" label="Cadastrar os novos e atualizar os que já existem" />
      <v-radio value="substituir" label="Substituir todos (apaga os registros atuais da tabela)" color="error" />
    </v-radio-group>

    <FileInputExcelFdb class="mt-4" @on-click="onClick" />

    <div class="my-4 text-gray-300">
      <p>
        A planilha precisa da coluna <strong>{{ contrato.chave }}</strong>. {{ explicacao }}
      </p>
      <p v-if="padroes">Nos cadastros, preenchidos automaticamente quando vierem vazios: {{ padroes }}.</p>
    </div>
  </div>
</template>
<script setup lang="ts">
  import type { ModoFdb } from "~/interface/recurso";

  const { validColumnsFDB } = useRecurso();
  const { apiTest, processar } = useApiFDB();
  const mainStore = useMainStore();
  const { contrato } = storeToRefs(mainStore);

  const modo = ref<Extract<ModoFdb, "inserir" | "inserirOuAtualizar" | "substituir">>("inserir");

  const explicacao = computed(
    () =>
      ({
        inserir: "Códigos que já existem no banco ou que se repetem na planilha são recusados, e nada é gravado.",
        inserirOuAtualizar:
          "Códigos novos são cadastrados; os que já existem são atualizados com as colunas da planilha (a data de cadastro deles não muda).",
        substituir:
          "Todos os registros atuais da tabela são apagados e substituídos pela planilha, de uma vez só. Antes de gravar, a tela mostra quantos serão apagados e pede confirmação.",
      })[modo.value],
  );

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
    await processar(modo.value);
  };
</script>
