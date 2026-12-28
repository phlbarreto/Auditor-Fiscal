<template>
  <v-container fluid grid-list-xs class="pa-8 pa-md-16">
    <!-- Logado: ferramentas -->
    <v-card v-if="user" class="text-center pa-4">
      <v-card-title primary-title> Auditor Fiscal </v-card-title>
      <v-card-text>
        <p>
          Simplifique a correção da sua base tributária. Compare arquivos,
          identifique erros e gere resultados prontos para o uso em poucos
          cliques.
        </p>
      </v-card-text>
      <v-card-item class="mb-8" v-if="temPermissao(PERMISSOES.fiscal)">
        <div class="pa-4 text-center">
          <v-card-text class="mb-4">
            O sistema processa e compara seus arquivos Excel, entregando uma
            exportação consolidada e corrigida.*
            <p class="text-body-2 text-gray-500">
              *O resultado depende da qualidade e padronização dos dados
              fornecidos.
            </p>
          </v-card-text>
          <v-btn
            v-for="button in routesFiscal"
            :key="button.name"
            class="mx-4"
            :to="button.link"
            :color="button.color"
            :appendIcon="button.icon"
            size="small"
            >{{ button.name }}</v-btn
          >
        </div>
      </v-card-item>

      <v-card-item>
        <div class="text-h5">Automação para o Siafw</div>
        <v-card-text>
          Cadastros e atualizações do banco de dados em lote</v-card-text
        >
        <div>
          <v-btn
            v-for="button in routesSiaf"
            :key="button.name"
            class="mx-4"
            :to="button.link"
            :color="button.color"
            :appendIcon="button.icon"
            size="small"
            >{{ button.name }}</v-btn
          >
        </div>
      </v-card-item>
    </v-card>

    <!-- Deslogado: apresentação + login -->
    <v-row v-else align="center">
      <v-col cols="12" md="7">
        <h1 class="text-h4 mb-4">Auditor Fiscal</h1>
        <p class="text-body-1 mb-6">
          Simplifique a correção da sua base tributária. Compare arquivos,
          identifique erros e gere resultados prontos para o uso em poucos
          cliques.
        </p>
        <v-list bg-color="transparent" density="compact">
          <v-list-item
            v-for="item in apresentacao"
            :key="item.titulo"
            :prepend-icon="item.icon"
            :title="item.titulo"
            :subtitle="item.descricao" />
        </v-list>
      </v-col>
      <v-col cols="12" md="5">
        <v-alert
          v-if="sessaoExpirada"
          type="warning"
          variant="tonal"
          class="mb-4"
          text="Sua sessão expirou. Entre novamente para continuar." />
        <LoginForm />
      </v-col>
    </v-row>
  </v-container>
</template>
<script setup lang="ts">
  definePageMeta({
    publica: true,
  });

  const userStore = useUserStore();
  const { user } = storeToRefs(userStore);
  const { temPermissao } = userStore;
  const route = useRoute();

  const sessaoExpirada = computed(() => route.query.sessao === "expirada");

  const apresentacao = [
    {
      titulo: "Validar NCM",
      descricao: "Confere os NCMs com a Tabela NCM oficial do Siscomex e corrige erros",
      icon: "mdi-shield-check",
    },
    {
      titulo: "Corrigir ICMS",
      descricao: "Cruza o Anexo 1 de ST da SEFAZ com sua base de produtos",
      icon: "mdi-file-compare",
    },
    {
      titulo: "Classificar IBS/CBS",
      descricao: "Confere o cClassTrib de cada produto com os anexos da LC 214",
      icon: "mdi-scale-balance",
    },
    {
      titulo: "Corrigir NCM",
      descricao: "Sugere o NCM pela descrição do produto",
      icon: "mdi-format-list-checks",
    },
    {
      titulo: "Importar XML",
      descricao: "Guarda os produtos e NCMs dos fornecedores a partir das NF-e de entrada",
      icon: "mdi-file-code",
    },
    {
      titulo: "Automação para o Siafw",
      descricao: "Cadastros e atualizações do banco de dados em lote",
      icon: "mdi-database-sync",
    },
  ];

  const routesFiscal = [
    {
      name: "Validar NCM",
      link: ROUTES.app.validarNcm,
      color: "primary",
      icon: "mdi-arrow-top-right-thick",
    },
    {
      name: "Corrigir ICMS",
      link: ROUTES.app.icms,
      color: "primary",
      icon: "mdi-arrow-top-right-thick",
    },
    {
      name: "Classificar IBS/CBS",
      link: ROUTES.app.ibsCbs,
      color: "primary",
      icon: "mdi-arrow-top-right-thick",
    },
    {
      name: "Corrigir NCM",
      link: ROUTES.app.ncm,
      color: "primary",
      icon: "mdi-arrow-top-right-thick",
    },
    {
      name: "Importar XML",
      link: ROUTES.app.xml,
      color: "primary",
      icon: "mdi-arrow-top-right-thick",
    },
  ];

  const routesSiaf = [
    {
      name: "atualizar",
      link: ROUTES.app.atualizarRecurso,
      color: "primary",
      icon: "mdi-sync",
    },
    {
      name: "cadastrar",
      link: ROUTES.app.inserirRecurso,
      color: "primary",
      icon: "mdi-plus",
    },
  ];
</script>
