<template>
  <v-container>
    <div class="mx-4 my-6">
      <v-card>
        <v-card-title>Validação de NCM</v-card-title>
        <v-card-item>
          <p>
            Compara o NCM de cada produto com a
            <strong>Tabela NCM vigente do Siscomex</strong>. NCMs inexistentes
            com uma única correção possível (zero à esquerda perdido, dígito a
            mais, faltando ou trocado) são corrigidos automaticamente; os
            demais ficam pendentes para você escolher. No final, gere o
            relatório em Excel.
          </p>
          <p class="text-body-2 text-medium-emphasis mt-2">
            Planilha exportada do Siafw com as colunas
            <code>PRO_COD</code>, <code>PRO_NOME</code> e <code>PRO_CF</code>
            na primeira linha. A correção trata erros de digitação: um NCM
            válido não garante que a classificação do produto esteja certa.
          </p>
        </v-card-item>
        <div class="w-[97%] mx-auto pb-2">
          <FileInput
            v-model="arquivo"
            label="Planilha de produtos (PRO_COD | PRO_NOME | PRO_CF)"
            accept=".xlsx"
            @update:model-value="processar" />
        </div>
      </v-card>

      <template v-if="linhas.length">
        <v-card class="my-4 pa-2">
          <v-card-text class="d-flex flex-wrap ga-2 align-center">
            <span class="text-body-2 mr-2">
              Tabela: {{ versao?.vigencia }} · {{ versao?.ato }}
            </span>
            <v-spacer />
            <v-chip
              v-for="filtro in filtros"
              :key="filtro.valor"
              :color="filtro.cor"
              :variant="filtroAtivo === filtro.valor ? 'flat' : 'tonal'"
              @click="filtroAtivo = filtro.valor">
              {{ filtro.rotulo }}: {{ filtro.total }}
            </v-chip>
          </v-card-text>
        </v-card>

        <v-card>
          <v-data-table
            :headers="cabecalhos"
            :items="linhasFiltradas"
            item-value="linha"
            density="compact"
            :items-per-page="25">
            <template #item.situacao="{ item }">
              <v-chip size="small" :color="COR_SITUACAO[item.situacao]">
                {{ ROTULO_SITUACAO[item.situacao] }}
              </v-chip>
            </template>

            <template #item.ncm="{ item }">
              <span v-if="item.situacao === 'valido'">{{ item.ncm }}</span>
              <v-combobox
                v-else
                :model-value="item.ncm"
                :items="opcoes(item)"
                :return-object="false"
                placeholder="Escolha ou digite"
                density="compact"
                variant="outlined"
                hide-details
                clearable
                class="min-w-[150px]"
                @update:model-value="(v: unknown) => escolher(item, v)" />
            </template>

            <template #item.detalhe="{ item }">
              <div class="text-caption py-1">
                <div v-if="item.regra" class="font-weight-medium">{{ item.regra }}</div>
                <div v-if="item.caminho" class="text-medium-emphasis">{{ item.caminho }}</div>
              </div>
            </template>
          </v-data-table>
        </v-card>

        <v-alert
          v-if="total.invalido"
          type="warning"
          variant="tonal"
          class="my-4"
          :text="`${total.invalido} produto(s) pendente(s): eles entram no relatório sem NCM final.`" />

        <v-btn block color="success" class="my-4" @click="gerarRelatorio">
          Gerar relatório
        </v-btn>
      </template>
    </div>
  </v-container>
</template>

<script setup lang="ts">
  import readXlsxFile from "read-excel-file";
  import writeXlsxFile from "write-excel-file";
  import type { ResultadoNcm, SituacaoNcm, VersaoNcm } from "~/utils/ncm";

  definePageMeta({
    permissao: ["fiscal"], // PERMISSOES.fiscal
  });

  interface Linha {
    linha: number;
    codigo: string;
    nome: string;
    ncmOriginal: string;
    situacao: SituacaoNcm;
    ncm: string | null;
    regra: string | null;
    caminho: string | null;
    resultado: ResultadoNcm;
  }

  const LOTE = 2000;
  const COR_SITUACAO: Record<SituacaoNcm, string> = {
    valido: "success",
    corrigido_auto: "info",
    corrigido_manual: "primary",
    invalido: "warning",
  };

  const { $toast } = useNuxtApp();
  const mainStore = useMainStore();
  const { loading } = storeToRefs(mainStore);

  const arquivo = ref<File | File[] | null>(null);
  const linhas = ref<Linha[]>([]);
  const versao = ref<VersaoNcm | null>(null);
  const filtroAtivo = ref<SituacaoNcm | "todos">("todos");

  const cabecalhos = [
    { title: "PRO_COD", key: "codigo", width: 90 },
    { title: "Produto", key: "nome" },
    { title: "NCM original", key: "ncmOriginal", width: 120 },
    { title: "Situação", key: "situacao", width: 190 },
    { title: "NCM final", key: "ncm", width: 190, sortable: false },
    { title: "Regra / descrição oficial", key: "detalhe", sortable: false },
  ];

  const total = computed(() => contarSituacoes(linhas.value));
  const filtros = computed(() => [
    { valor: "todos" as const, rotulo: "Todos", cor: undefined, total: linhas.value.length },
    ...(Object.keys(ROTULO_SITUACAO) as SituacaoNcm[]).map((s) => ({
      valor: s,
      rotulo: ROTULO_SITUACAO[s],
      cor: COR_SITUACAO[s],
      total: total.value[s],
    })),
  ]);
  const linhasFiltradas = computed(() =>
    filtroAtivo.value === "todos"
      ? linhas.value
      : linhas.value.filter((l) => l.situacao === filtroAtivo.value),
  );

  async function processar() {
    const file = Array.isArray(arquivo.value) ? arquivo.value[0] : arquivo.value;
    linhas.value = [];
    versao.value = null;
    filtroAtivo.value = "todos";
    if (!file) return;

    loading.value = true;
    try {
      const rows = await readXlsxFile(file);
      const { produtos, erro } = extrairProdutos(rows);
      if (erro) {
        $toast.error(erro);
        return;
      }
      if (!produtos.length) {
        $toast.error("A planilha não tem produtos.");
        return;
      }

      const resultados: ResultadoNcm[] = [];
      for (const bloco of chunkArray(produtos, LOTE)) {
        const resposta = await $fetch<{ versao: VersaoNcm; resultados: ResultadoNcm[] }>(
          ROUTES.api.ncmValidar,
          { method: "POST", body: { produtos: bloco.map((p) => ({ ncm: p.ncm })) } },
        );
        versao.value = resposta.versao;
        resultados.push(...resposta.resultados);
      }

      linhas.value = produtos.map((p, i) => ({
        linha: p.linha,
        codigo: p.codigo,
        nome: p.nome,
        ...aplicarResultado(resultados[i]),
        resultado: resultados[i],
      }));
      if (total.value.invalido) filtroAtivo.value = "invalido";
    } catch (error: any) {
      $toast.error(error?.data?.message || "Não foi possível validar a planilha.");
    } finally {
      loading.value = false;
    }
  }

  function aplicarResultado(r: ResultadoNcm) {
    return {
      ncmOriginal: r.ncmOriginal,
      situacao: r.situacao as SituacaoNcm,
      ncm: r.ncm,
      regra: r.regra,
      caminho: r.caminho,
    };
  }

  function opcoes(item: Linha) {
    const candidatos = item.resultado.candidatos.map((c) => ({
      title: `${c.codigo} — ${c.regra}`,
      value: c.codigo,
    }));
    // Corrigido automaticamente: a correção também aparece entre as opções
    if (item.resultado.ncm && !candidatos.some((c) => c.value === item.resultado.ncm)) {
      candidatos.unshift({
        title: `${item.resultado.ncm} — ${item.resultado.regra}`,
        value: item.resultado.ncm,
      });
    }
    return candidatos;
  }

  async function escolher(item: Linha, valor: unknown) {
    const codigo = soDigitos(valor);

    // Limpou: volta ao resultado da validação
    if (!codigo) {
      Object.assign(item, aplicarResultado(item.resultado));
      return;
    }
    if (codigo === item.ncm) return;

    if (codigo.length !== 8) {
      $toast.error("Informe o NCM com 8 dígitos.");
      return;
    }

    // Correção automática escolhida de volta
    if (codigo === item.resultado.ncm) {
      Object.assign(item, aplicarResultado(item.resultado));
      return;
    }

    const candidato = item.resultado.candidatos.find((c) => c.codigo === codigo);
    try {
      const caminho =
        candidato?.caminho ??
        (await $fetch<{ caminho: string }>(`${ROUTES.api.ncm}/${codigo}`)).caminho;
      Object.assign(item, {
        situacao: "corrigido_manual",
        ncm: codigo,
        regra: REGRAS.manual,
        caminho,
      });
    } catch (error: any) {
      $toast.error(error?.data?.message || `NCM ${codigo} não encontrado na tabela oficial.`);
    }
  }

  async function gerarRelatorio() {
    if (!versao.value) return;
    const agora = new Date();
    const { resumo, produtos, siafw } = montarRelatorio(
      linhas.value,
      versao.value,
      agora.toLocaleString("pt-BR"),
    );
    const carimbo = agora.toISOString().slice(0, 16).replace(/[-:T]/g, "");
    await writeXlsxFile([resumo, produtos, siafw] as any, {
      sheets: ["Resumo", "Produtos", "Para o Siafw"],
      columns: [
        [{ width: 34 }, { width: 50 }],
        [{ width: 10 }, { width: 45 }, { width: 14 }, { width: 26 }, { width: 12 }, { width: 40 }, { width: 90 }],
        [{ width: 10 }, { width: 12 }],
      ],
      fileName: `validacao-ncm-${carimbo}.xlsx`,
    });
  }
</script>
