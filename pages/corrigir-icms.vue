<template>
  <v-container fluid>
    <div class="mx-4 my-6">
      <v-card>
        <v-card-title>Correção do ICMS (substituição tributária)</v-card-title>
        <v-card-item>
          <p>
            Confere a tributação de cada produto com o
            <strong>Anexo 1 do RICMS/BA</strong> (mercadorias sujeitas à
            substituição tributária): NCM no anexo pede tributação com ST; fora
            do anexo, sem ST.
          </p>
          <p class="mt-2">
            O anexo também restringe pela descrição (ex.: "tubos de plástico
            <em>para uso na construção</em>"). Quando a descrição do item é mais
            estreita que o NCM, a divergência fica para você decidir; as demais
            podem ser aceitas em lote. No final, gere o relatório em Excel.
          </p>
          <p class="text-body-2 text-medium-emphasis mt-2">
            Planilha exportada do Siafw com <code>PRO_COD</code>,
            <code>PRO_NOME</code>, <code>PRO_CF</code> e
            <code>{{ REGRAS_ICMS[regime].coluna }}</code> na primeira linha
            <template v-if="regime === 'simples'">(<code>CFOP_CODSN</code> opcional)</template>
            <template v-else>(<code>PRO_ICMS</code> opcional)</template>.
          </p>
          <p v-if="versao" class="text-body-2 mt-2">
            Anexo: {{ versao.vigencia }}
            <span class="text-medium-emphasis">· {{ versao.ato }}</span>
          </p>
        </v-card-item>
        <div class="w-[97%] mx-auto pb-2 d-flex flex-wrap ga-4 align-center">
          <v-btn-toggle
            v-model="regime"
            mandatory
            density="comfortable"
            variant="outlined"
            divided
            color="primary"
            @update:model-value="processar">
            <v-btn value="simples">Simples Nacional</v-btn>
            <v-btn value="normal">Regime normal</v-btn>
          </v-btn-toggle>
          <FileInput
            v-model="arquivo"
            class="flex-grow-1"
            :label="`Planilha de produtos (PRO_COD | PRO_NOME | PRO_CF | ${REGRAS_ICMS[regime].coluna})`"
            accept=".xlsx"
            @update:model-value="processar" />
        </div>
      </v-card>

      <template v-if="linhas.length">
        <v-card class="my-4 pa-2">
          <v-card-text class="d-flex flex-wrap ga-2 align-center">
            <span class="text-body-2 mr-2">
              {{ total.naSt }} de {{ total.total }} produtos com NCM no Anexo 1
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
            <v-btn
              v-if="emLote.length"
              size="small"
              color="secondary"
              variant="flat"
              @click="aceitarEmLote">
              Aceitar {{ emLote.length }} sem restrição
            </v-btn>
          </v-card-text>
        </v-card>

        <v-card>
          <v-data-table
            :headers="cabecalhos"
            :items="linhasFiltradas"
            item-value="linha"
            density="compact"
            :items-per-page="25">
            <template #item.ncm="{ item }">
              <div class="py-1">
                <div>{{ item.ncm ?? item.ncmOriginal }}</div>
                <div v-if="item.caminho" class="text-caption text-medium-emphasis">
                  {{ ultimoNivel(item.caminho) }}
                </div>
              </div>
            </template>

            <template #item.anexo="{ item }">
              <div v-if="item.itens.length" class="text-caption py-1">
                <div v-for="i in item.itens" :key="i.item" class="mb-1">
                  <strong>{{ i.item }}</strong>
                  <span v-if="i.cest" class="text-medium-emphasis"> · CEST {{ i.cest }}</span>
                  — {{ i.descricao }}
                  <v-chip
                    v-if="i.restricao.length"
                    size="x-small"
                    color="warning"
                    variant="tonal"
                    class="ml-1">
                    confira: {{ i.restricao.join(", ") }}
                  </v-chip>
                </div>
              </div>
              <span v-else-if="item.situacao !== 'sem_ncm'" class="text-caption text-medium-emphasis">
                fora do anexo
              </span>
            </template>

            <template #item.tributacao="{ item }">
              <div class="text-no-wrap">
                <span :class="item.esperado ? 'text-decoration-line-through text-medium-emphasis' : ''">
                  {{ formatarTributacao(item.tributacao, regime) }}
                  <template v-if="colunas.cfop && item.cfop"> · {{ item.cfop }}</template>
                </span>
                <template v-if="item.esperado">
                  →
                  <strong>
                    {{ formatarTributacao(item.esperado.tributacao, regime) }}
                    <template v-if="item.esperado.cfop"> · {{ item.esperado.cfop }}</template>
                    <template v-if="item.esperado.aliquota !== null"> · {{ item.esperado.aliquota }}%</template>
                  </strong>
                </template>
              </div>
            </template>

            <template #item.situacao="{ item }">
              <div class="py-1">
                <v-chip size="small" :color="COR_SITUACAO[item.situacao]">
                  {{ ROTULO_SITUACAO_ICMS[item.situacao] }}
                </v-chip>
                <div v-if="item.motivo" class="text-caption mt-1">{{ item.motivo }}</div>
                <v-btn-toggle
                  v-if="item.situacao === 'diverge'"
                  :model-value="item.decisao"
                  density="compact"
                  divided
                  variant="outlined"
                  class="mt-1"
                  @update:model-value="(v: DecisaoIcms | undefined) => (item.decisao = v ?? null)">
                  <v-btn value="aceito" size="x-small" color="secondary">Aceitar</v-btn>
                  <v-btn value="mantido" size="x-small">Manter</v-btn>
                </v-btn-toggle>
              </div>
            </template>
          </v-data-table>
        </v-card>

        <v-alert
          v-if="versao?.foraDaComparacao.length"
          type="info"
          variant="tonal"
          class="my-4"
          :text="`Fora da comparação (o anexo remete a outro anexo, sem NCM): ${versao.foraDaComparacao.join('; ')}.`" />
        <v-alert
          v-if="total.pendente"
          type="warning"
          variant="tonal"
          class="my-4"
          :text="`${total.pendente} divergência(s) sem decisão: elas entram no relatório como pendentes e ficam fora da aba Para o Siafw.`" />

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
  import type {
    ColunasOpcionais,
    DecisaoIcms,
    ItemAnexo,
    LinhaIcms,
    Regime,
    SituacaoIcms,
    VersaoAnexo,
  } from "~/utils/st";
  import type { ResultadoNcm } from "~/utils/ncm";

  definePageMeta({
    permissao: ["fiscal"], // PERMISSOES.fiscal
  });

  interface Linha extends LinhaIcms {
    linha: number;
  }

  type Filtro = SituacaoIcms | "todos" | "restritas";

  const LOTE = 2000;
  const COR_SITUACAO: Record<SituacaoIcms, string> = {
    confere: "success",
    diverge: "error",
    sem_ncm: "warning",
  };

  const { $toast } = useNuxtApp();
  const mainStore = useMainStore();
  const { loading } = storeToRefs(mainStore);

  const regime = ref<Regime>("simples");
  const arquivo = ref<File | File[] | null>(null);
  const linhas = ref<Linha[]>([]);
  const colunas = ref<ColunasOpcionais>({ cfop: false, aliquota: false });
  const versao = ref<VersaoAnexo | null>(null);
  const itensAnexo = ref<ItemAnexo[]>([]);
  const filtroAtivo = ref<Filtro>("todos");

  const cabecalhos = computed(() => [
    { title: "PRO_COD", key: "codigo", width: 80 },
    { title: "Produto", key: "nome" },
    { title: "NCM", key: "ncm", width: 170, sortable: false },
    { title: "Item do Anexo 1", key: "anexo", sortable: false, minWidth: 320 },
    {
      title: `${REGRAS_ICMS[regime.value].coluna}${colunas.value.cfop ? " · CFOP" : ""}`,
      key: "tributacao",
      width: 190,
      sortable: false,
    },
    { title: "Situação", key: "situacao", width: 200, sortable: false },
  ]);

  const total = computed(() => contarIcms(linhas.value));
  const filtros = computed(() => [
    { valor: "todos" as Filtro, rotulo: "Todos", cor: undefined, total: total.value.total },
    { valor: "diverge" as Filtro, rotulo: "Divergem", cor: "error", total: total.value.diverge },
    { valor: "restritas" as Filtro, rotulo: "Com restrição", cor: "warning", total: total.value.restritas },
    { valor: "confere" as Filtro, rotulo: "Conferem", cor: "success", total: total.value.confere },
    { valor: "sem_ncm" as Filtro, rotulo: "Sem NCM válido", cor: "warning", total: total.value.semNcm },
  ]);
  const linhasFiltradas = computed(() => {
    const f = filtroAtivo.value;
    if (f === "todos") return linhas.value;
    if (f === "restritas") return linhas.value.filter((l) => l.situacao === "diverge" && l.restrito);
    return linhas.value.filter((l) => l.situacao === f);
  });
  const emLote = computed(() => linhas.value.filter(aceitavelEmLote));

  const ultimoNivel = (caminho: string) => caminho.split(" > ").at(-1);

  async function carregarAnexo() {
    if (itensAnexo.value.length) return;
    const resposta = await $fetch<{ versao: VersaoAnexo; itens: ItemAnexo[] }>(
      ROUTES.api.stAnexo,
    );
    versao.value = resposta.versao;
    itensAnexo.value = resposta.itens;
  }

  async function processar() {
    const file = Array.isArray(arquivo.value) ? arquivo.value[0] : arquivo.value;
    linhas.value = [];
    filtroAtivo.value = "todos";
    if (!file) return;

    loading.value = true;
    try {
      await carregarAnexo();
      const rows = await readXlsxFile(file);
      const { produtos, colunas: opcionais, erro } = extrairProdutosIcms(rows, regime.value);
      if (erro) {
        $toast.error(erro);
        return;
      }
      if (!produtos.length) {
        $toast.error("A planilha não tem produtos.");
        return;
      }
      colunas.value = opcionais;

      // NCM pela Tabela NCM oficial: corrige o zero à esquerda perdido e traz
      // a descrição oficial
      const resultados: ResultadoNcm[] = [];
      for (const bloco of chunkArray(produtos, LOTE)) {
        const resposta = await $fetch<{ resultados: ResultadoNcm[] }>(ROUTES.api.ncmValidar, {
          method: "POST",
          body: { produtos: bloco.map((p) => ({ ncm: p.ncm })) },
        });
        resultados.push(...resposta.resultados);
      }

      linhas.value = produtos.map((p, i) => {
        const ncm = resultados[i].ncm;
        return {
          linha: p.linha,
          codigo: p.codigo,
          nome: p.nome,
          ncmOriginal: p.ncm,
          ncm,
          caminho: resultados[i].caminho,
          tributacao: p.tributacao,
          cfop: p.cfop,
          aliquota: p.aliquota,
          decisao: null,
          ...classificarIcms({ ...p, ncm }, itensAnexo.value, regime.value, opcionais),
        };
      });
      if (total.value.diverge) filtroAtivo.value = "diverge";
    } catch (error: any) {
      $toast.error(error?.data?.message || "Não foi possível conferir a planilha.");
    } finally {
      loading.value = false;
    }
  }

  function aceitarEmLote() {
    const lista = emLote.value;
    for (const l of lista) l.decisao = "aceito";
    $toast.success(`${lista.length} divergência(s) aceita(s).`);
  }

  async function gerarRelatorio() {
    if (!versao.value) return;
    const agora = new Date();
    const { resumo, produtos, divergencias, siafw } = montarRelatorioIcms(
      linhas.value,
      versao.value,
      regime.value,
      colunas.value,
      agora.toLocaleString("pt-BR"),
    );
    const carimbo = agora.toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const largura = (n: number) => ({ width: n });
    await writeXlsxFile([resumo, produtos, divergencias, siafw] as any, {
      sheets: ["Resumo", "Produtos", "Divergências", "Para o Siafw"],
      columns: [
        [largura(48), largura(80)],
        [10, 45, 12, 60, 10, 30, 80, 40, 12, 12, 12, 12, 12, 16, 40, 22].map(largura),
        [10, 45, 12, 60, 35, 30, 80, 40, 12, 12, 12, 12, 40, 22].map(largura),
        [10, 12, 14, 12].map(largura),
      ],
      fileName: `correcao-icms-${carimbo}.xlsx`,
    });
  }
</script>
