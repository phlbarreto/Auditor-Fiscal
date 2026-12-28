<template>
  <v-container fluid>
    <div class="mx-4 my-6">
      <v-card>
        <v-card-title>Classificação do IBS e da CBS (cClassTrib)</v-card-title>
        <v-card-item>
          <p>
            Confere o CST e o <strong>cClassTrib</strong> de cada produto com os
            <strong>anexos de bens da LC 214/2025</strong> (reduções de 60% e
            100%): NCM fora dos anexos fica em tributação integral (000001).
          </p>
          <p class="mt-2">
            A redução depende do NCM <em>e</em> do produto: nos anexos de uso
            específico (dispositivos médicos, acessibilidade, nutrição, insumos
            agropecuários) e nos itens mais estreitos que o NCM (ex.: "Água
            sanitária" no 3808.94.19), o produto vai para
            <strong>revisão</strong> e você decide. O cClassTrib que o
            fornecedor usou na NF-e aparece como referência.
          </p>
          <p class="text-body-2 text-medium-emphasis mt-2">
            Planilha exportada do Siafw com <code>PRO_COD</code>,
            <code>PRO_NOME</code>, <code>PRO_CF</code>,
            <code>PRO_ST_IBS_CBS</code> e <code>PRO_CLAS_IBS_CBS</code> na
            primeira linha (as reduções <code>PRO_SAI_REF_*_RED</code> e o
            <code>PRO_REF</code> são opcionais). As alíquotas de referência não
            são alteradas.
          </p>
          <p v-if="versoes" class="text-body-2 mt-2">
            cClassTrib v{{ versoes.cclasstrib.versao }}
            <span class="text-medium-emphasis">
              · LC 214/2025 importada em {{ versoes.lc214.importadaEm.slice(0, 10) }}
            </span>
          </p>
        </v-card-item>
        <div class="w-[97%] mx-auto pb-2">
          <FileInput
            v-model="arquivo"
            label="Planilha de produtos (PRO_COD | PRO_NOME | PRO_CF | PRO_ST_IBS_CBS | PRO_CLAS_IBS_CBS)"
            accept=".xlsx"
            @update:model-value="processar" />
        </div>
      </v-card>

      <template v-if="linhas.length">
        <v-card class="my-4 pa-2">
          <v-card-text class="d-flex flex-wrap ga-2 align-center">
            <span class="text-body-2 mr-2">
              {{ total.emAnexo }} de {{ total.total }} produtos com NCM em anexo da LC 214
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
            <v-btn
              v-if="manterEmLote.length"
              size="small"
              variant="tonal"
              @click="manterSemReducao">
              Manter sem redução {{ manterEmLote.length }} em revisão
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
                  {{ item.caminho.split(" > ").at(-1) }}
                </div>
              </div>
            </template>

            <template #item.atual="{ item }">
              <div class="text-caption py-1">
                <strong class="text-body-2">{{ item.cst ?? "—" }} / {{ item.cClassTrib ?? "—" }}</strong>
                <div v-if="item.atual" class="text-medium-emphasis">{{ item.atual.nome }}</div>
                <div v-if="item.fornecedor" class="mt-1">
                  Fornecedor: <strong>{{ item.fornecedor.cClassTrib }}</strong>
                  <span class="text-medium-emphasis">({{ item.fornecedor.nome }}, NF {{ item.fornecedor.nota }})</span>
                </div>
              </div>
            </template>

            <template #item.lc214="{ item }">
              <div v-if="item.opcoes.length" class="text-caption py-1">
                <div v-for="o in item.opcoes" :key="o.classTrib.codigo" class="mb-1">
                  <strong>{{ o.classTrib.codigo }}</strong>
                  <span class="text-medium-emphasis"> (redução {{ o.classTrib.pRedIbs }}%)</span>
                  <div v-for="i in o.itens" :key="`${i.anexo}-${i.item}`">
                    Anexo {{ romano(i.anexo) }}, item {{ i.item }} —
                    <template v-if="i.grupo">{{ i.grupo }} › </template>{{ i.descricao }}
                    <v-chip
                      v-if="motivoRestricao(i)"
                      size="x-small"
                      color="warning"
                      variant="tonal"
                      class="ml-1">
                      {{ motivoRestricao(i) }}
                    </v-chip>
                  </div>
                </div>
              </div>
              <span v-else-if="item.situacao !== 'sem_ncm'" class="text-caption text-medium-emphasis">
                fora dos anexos
              </span>
            </template>

            <template #item.situacao="{ item }">
              <div class="py-1">
                <v-chip size="small" :color="COR_SITUACAO[item.situacao]">
                  {{ ROTULO_SITUACAO_IBS_CBS[item.situacao] }}
                </v-chip>
                <div v-if="item.esperado && item.situacao === 'diverge'" class="text-caption mt-1">
                  Proposto: <strong>{{ item.esperado.cst }} / {{ item.esperado.codigo }}</strong>
                </div>
                <div v-if="item.motivo" class="text-caption mt-1">{{ item.motivo }}</div>
                <v-btn-toggle
                  v-if="item.situacao === 'diverge' || item.situacao === 'revisar'"
                  :model-value="valorDecisao(item)"
                  density="compact"
                  divided
                  variant="outlined"
                  class="mt-1 flex-wrap"
                  @update:model-value="(v: string | undefined) => decidir(item, v ?? null)">
                  <v-btn
                    v-for="codigo in opcoesDeAplicar(item)"
                    :key="codigo"
                    :value="codigo"
                    size="x-small"
                    color="secondary">
                    Aplicar {{ codigo }}
                  </v-btn>
                  <v-btn value="mantido" size="x-small">Manter</v-btn>
                </v-btn-toggle>
              </div>
            </template>
          </v-data-table>
        </v-card>

        <v-alert
          v-if="total.pendente"
          type="warning"
          variant="tonal"
          class="my-4"
          :text="`${total.pendente} produto(s) sem decisão: eles entram no relatório como pendentes e ficam fora da aba Para o Siafw.`" />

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
    ClassTrib,
    ItemLc214,
    LinhaIbsCbs,
    ProdutoIbsCbs,
    SituacaoIbsCbs,
    VersoesIbsCbs,
  } from "~/utils/ibscbs";
  import type { ReferenciaNcm, ResultadoNcm } from "~/utils/ncm";

  definePageMeta({
    permissao: ["fiscal"], // PERMISSOES.fiscal
  });

  interface Linha extends LinhaIbsCbs {
    linha: number;
  }

  type Filtro = SituacaoIbsCbs | "todos";

  const LOTE = 2000;
  const COR_SITUACAO: Record<SituacaoIbsCbs, string> = {
    confere: "success",
    diverge: "error",
    revisar: "warning",
    sem_ncm: "grey",
  };

  const { $toast } = useNuxtApp();
  const mainStore = useMainStore();
  const { loading } = storeToRefs(mainStore);

  const arquivo = ref<File | File[] | null>(null);
  const linhas = ref<Linha[]>([]);
  const versoes = ref<VersoesIbsCbs | null>(null);
  const tabela = ref<ClassTrib[]>([]);
  const itensLc214 = ref<ItemLc214[]>([]);
  const filtroAtivo = ref<Filtro>("todos");

  const cabecalhos = [
    { title: "PRO_COD", key: "codigo", width: 80 },
    { title: "Produto", key: "nome" },
    { title: "NCM", key: "ncm", width: 160, sortable: false },
    { title: "CST / cClassTrib atual", key: "atual", width: 220, sortable: false },
    { title: "Anexos da LC 214", key: "lc214", sortable: false, minWidth: 320 },
    { title: "Situação", key: "situacao", width: 230, sortable: false },
  ];

  const total = computed(() => contarIbsCbs(linhas.value));
  const filtros = computed(() => [
    { valor: "todos" as Filtro, rotulo: "Todos", cor: undefined, total: total.value.total },
    { valor: "diverge" as Filtro, rotulo: "Divergem", cor: "error", total: total.value.diverge },
    { valor: "revisar" as Filtro, rotulo: "Revisar", cor: "warning", total: total.value.revisar },
    { valor: "confere" as Filtro, rotulo: "Conferem", cor: "success", total: total.value.confere },
    { valor: "sem_ncm" as Filtro, rotulo: "Sem NCM válido", cor: "grey", total: total.value.semNcm },
  ]);
  const linhasFiltradas = computed(() =>
    filtroAtivo.value === "todos"
      ? linhas.value
      : linhas.value.filter((l) => l.situacao === filtroAtivo.value),
  );
  const emLote = computed(() => linhas.value.filter(aceitavelEmLoteIbsCbs));
  // Em revisão, já sem redução e sem decisão: confirmar em lote não altera nada
  const manterEmLote = computed(() =>
    linhas.value.filter(
      (l) => l.situacao === "revisar" && l.decisao === null && l.cClassTrib === CLASSIFICACAO_PADRAO,
    ),
  );

  async function carregarTabelas() {
    if (tabela.value.length) return;
    const r = await $fetch<{ versoes: VersoesIbsCbs; tabela: ClassTrib[]; itens: ItemLc214[] }>(
      ROUTES.api.ibsCbsTabelas,
    );
    versoes.value = r.versoes;
    tabela.value = r.tabela;
    itensLc214.value = r.itens;
  }

  // Referência dos fornecedores: só avisa se falhar
  async function buscarFornecedores(produtos: ProdutoIbsCbs[]) {
    const referencias: Array<ReferenciaNcm | null> = [];
    try {
      for (const bloco of chunkArray(produtos, LOTE)) {
        const r = await $fetch<{ referencias: Array<ReferenciaNcm | null> }>(
          ROUTES.api.ncmReferencias,
          {
            method: "POST",
            body: { produtos: bloco.map((p) => ({ nome: p.nome, ref: p.ref || null })) },
          },
        );
        referencias.push(...r.referencias);
      }
    } catch {
      $toast.warning("Não foi possível consultar o cClassTrib dos fornecedores.");
    }
    return referencias;
  }

  async function processar() {
    const file = Array.isArray(arquivo.value) ? arquivo.value[0] : arquivo.value;
    linhas.value = [];
    filtroAtivo.value = "todos";
    if (!file) return;

    loading.value = true;
    try {
      await carregarTabelas();
      const { produtos, temReducoes, erro } = extrairProdutosIbsCbs(await readXlsxFile(file));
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
        const r = await $fetch<{ resultados: ResultadoNcm[] }>(ROUTES.api.ncmValidar, {
          method: "POST",
          body: { produtos: bloco.map((p) => ({ ncm: p.ncm })) },
        });
        resultados.push(...r.resultados);
      }
      const referencias = await buscarFornecedores(produtos);

      linhas.value = produtos.map((p, i) => {
        const ncm = resultados[i].ncm;
        const ref = referencias[i];
        return {
          ...p,
          ncmOriginal: p.ncm,
          ncm,
          caminho: resultados[i].caminho,
          fornecedor:
            ref?.cClassTrib && ref.confianca !== "baixa"
              ? { nome: ref.fornecedorNome, cClassTrib: ref.cClassTrib, descricao: ref.descricao, nota: ref.ultimaNota }
              : null,
          decisao: null,
          escolhido: null,
          ...classificarIbsCbs({ ...p, ncm }, itensLc214.value, tabela.value, temReducoes),
        };
      });
      if (total.value.diverge) filtroAtivo.value = "diverge";
      else if (total.value.revisar) filtroAtivo.value = "revisar";
    } catch (error: any) {
      $toast.error(error?.data?.message || "Não foi possível classificar a planilha.");
    } finally {
      loading.value = false;
    }
  }

  // Códigos que podem ser aplicados: o proposto (diverge) ou as reduções
  // possíveis (revisar)
  function opcoesDeAplicar(l: Linha) {
    if (l.situacao === "diverge") return l.esperado ? [l.esperado.codigo] : [];
    const codigos = l.opcoes.map((o) => o.classTrib.codigo);
    // com redução restrita cadastrada, a alternativa é voltar para 000001
    if (l.cClassTrib !== CLASSIFICACAO_PADRAO) codigos.push(CLASSIFICACAO_PADRAO);
    return codigos.filter((c) => c !== l.cClassTrib);
  }

  const valorDecisao = (l: Linha) =>
    l.decisao === "mantido" ? "mantido" : l.decisao === "aceito" ? l.escolhido?.codigo : undefined;

  function decidir(l: Linha, valor: string | null) {
    if (!valor) {
      Object.assign(l, { decisao: null, escolhido: null });
    } else if (valor === "mantido") {
      Object.assign(l, { decisao: "mantido", escolhido: null });
    } else {
      const escolhido = tabela.value.find((c) => c.codigo === valor) ?? null;
      Object.assign(l, { decisao: escolhido ? "aceito" : null, escolhido });
    }
  }

  function aceitarEmLote() {
    const lista = emLote.value;
    for (const l of lista) decidir(l, l.esperado!.codigo);
    $toast.success(`${lista.length} classificação(ões) aplicada(s).`);
  }

  function manterSemReducao() {
    const lista = manterEmLote.value;
    for (const l of lista) decidir(l, "mantido");
    $toast.success(`${lista.length} produto(s) mantido(s) em tributação integral.`);
  }

  async function gerarRelatorio() {
    if (!versoes.value) return;
    const agora = new Date();
    const { resumo, produtos, revisao, siafw } = montarRelatorioIbsCbs(
      linhas.value,
      versoes.value,
      agora.toLocaleString("pt-BR"),
    );
    const carimbo = agora.toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const largura = (n: number) => ({ width: n });
    await writeXlsxFile([resumo, produtos, revisao, siafw] as any, {
      sheets: ["Resumo", "Produtos", "Revisão", "Para o Siafw"],
      columns: [
        [largura(52), largura(90)],
        [10, 45, 12, 60, 10, 45, 90, 40, 45, 35, 14, 50, 22, 45].map(largura),
        [10, 45, 12, 60, 45, 12, 90, 40, 45, 45, 50, 22, 45].map(largura),
        [10, 16, 18, 24, 24, 22].map(largura),
      ],
      fileName: `classificacao-ibs-cbs-${carimbo}.xlsx`,
    });
  }
</script>
