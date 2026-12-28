<template>
  <v-container fluid>
    <div class="mx-4 my-6">
      <v-card>
        <v-card-title>Validação de NCM</v-card-title>
        <v-card-item>
          <p>
            Compara o NCM de cada produto com a
            <strong>Tabela NCM vigente do Siscomex</strong>. NCMs inexistentes
            com uma única correção possível (zero à esquerda perdido, dígito a
            mais, faltando ou trocado) são corrigidos automaticamente; os
            demais ficam pendentes para você escolher.
          </p>
          <p class="mt-2">
            Depois, procura o mesmo produto nas <strong>NF-e de entrada</strong>
            importadas (pela descrição ou pelo <code>PRO_REF</code>) e mostra o
            NCM que o fornecedor usa. Nas divergências, você decide: aceitar o
            NCM do fornecedor ou manter o do cliente. No final, gere o relatório
            em Excel.
          </p>
          <p class="text-body-2 text-medium-emphasis mt-2">
            Planilha exportada do Siafw com as colunas <code>PRO_COD</code>,
            <code>PRO_NOME</code> e <code>PRO_CF</code> na primeira linha
            (<code>PRO_REF</code> é opcional). Um NCM válido não garante que a
            classificação esteja certa: por isso a comparação com os
            fornecedores.
          </p>
        </v-card-item>
        <div class="w-[97%] mx-auto pb-2">
          <FileInput
            v-model="arquivo"
            label="Planilha de produtos (PRO_COD | PRO_NOME | PRO_CF | PRO_REF opcional)"
            accept=".xlsx"
            @update:model-value="processar" />
        </div>
      </v-card>

      <template v-if="linhas.length">
        <v-card class="my-4 pa-2">
          <v-card-text class="d-flex flex-column ga-3">
            <div class="d-flex flex-wrap ga-2 align-center">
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
            </div>
            <div class="d-flex flex-wrap ga-2 align-center">
              <span class="text-body-2 mr-2">
                Fornecedores:
                <template v-if="base?.produtos">
                  {{ base.produtos }} produtos de {{ base.fornecedores }}
                  fornecedores nas NF-e importadas
                </template>
                <template v-else>nenhuma NF-e importada (use Importar XML)</template>
              </span>
              <v-spacer />
              <v-chip
                v-for="filtro in filtrosFornecedor"
                :key="filtro.valor"
                :color="filtro.cor"
                :variant="filtroAtivo === filtro.valor ? 'flat' : 'tonal'"
                @click="filtroAtivo = filtro.valor">
                {{ filtro.rotulo }}: {{ filtro.total }}
              </v-chip>
              <v-btn
                v-if="altaConfiancaPendentes.length"
                size="small"
                color="secondary"
                variant="flat"
                @click="aceitarAltaConfianca">
                Aceitar {{ altaConfiancaPendentes.length }} de alta confiança
              </v-btn>
            </div>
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
              <span v-if="item.situacao === 'valido' || item.situacao === 'corrigido_fornecedor'">
                {{ item.ncm }}
              </span>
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

            <template #item.fornecedor="{ item }">
              <div v-if="item.referencia" class="text-caption py-1">
                <div class="d-flex align-center ga-1 flex-wrap">
                  <strong class="text-body-2">{{ item.referencia.ncm }}</strong>
                  <v-chip size="x-small" :color="COR_CONFIANCA[item.referencia.confianca]">
                    {{ ROTULO_CONFIANCA[item.referencia.confianca] }}
                  </v-chip>
                  <v-chip
                    v-if="compararFornecedor(item) === 'confere'"
                    size="x-small"
                    color="success"
                    variant="tonal">
                    confere
                  </v-chip>
                  <v-chip v-else size="x-small" color="error" variant="tonal">diverge</v-chip>
                  <v-chip
                    v-if="!item.referencia.vigente"
                    size="x-small"
                    color="warning">
                    fora da tabela
                  </v-chip>
                </div>
                <div v-if="item.referencia.caminho" class="text-medium-emphasis">
                  {{ item.referencia.caminho }}
                </div>
                <div class="mt-1">
                  {{ item.referencia.fornecedorNome }} — "{{ item.referencia.descricao }}"
                  (NF {{ item.referencia.ultimaNota }};
                  {{ item.referencia.notas }} nota{{ item.referencia.notas > 1 ? "s" : "" }})
                </div>
                <v-btn-toggle
                  v-if="compararFornecedor(item) === 'diverge'"
                  :model-value="item.decisao"
                  density="compact"
                  divided
                  variant="outlined"
                  class="mt-1"
                  @update:model-value="(v: DecisaoFornecedor | undefined) => decidir(item, v ?? null)">
                  <v-btn
                    value="aceito"
                    size="x-small"
                    color="secondary"
                    :disabled="!item.referencia.vigente">
                    Aceitar
                  </v-btn>
                  <v-btn value="mantido" size="x-small">Manter</v-btn>
                </v-btn-toggle>
              </div>
              <span v-else class="text-caption text-medium-emphasis">—</span>
            </template>
          </v-data-table>
        </v-card>

        <v-alert
          v-if="total.invalido"
          type="warning"
          variant="tonal"
          class="my-4"
          :text="`${total.invalido} produto(s) pendente(s): eles entram no relatório sem NCM final.`" />
        <v-alert
          v-if="totalFornecedor.pendente"
          type="info"
          variant="tonal"
          class="my-4"
          :text="`${totalFornecedor.pendente} divergência(s) com fornecedores sem decisão: elas entram no relatório como pendentes.`" />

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
  import type { Confianca } from "~/utils/fornecedores";
  import type {
    BaseFornecedores,
    DecisaoFornecedor,
    LinhaRelatorio,
    ReferenciaNcm,
    ResultadoNcm,
    SituacaoNcm,
    VersaoNcm,
  } from "~/utils/ncm";

  definePageMeta({
    permissao: ["fiscal"], // PERMISSOES.fiscal
  });

  interface Linha extends LinhaRelatorio {
    linha: number;
    resultado: ResultadoNcm;
    // situação e regra antes de aceitar o NCM do fornecedor
    anterior: { situacao: SituacaoNcm; regra: string | null } | null;
  }

  type Filtro = SituacaoNcm | "todos" | "diverge" | "confere";

  const LOTE = 2000;
  const COR_SITUACAO: Record<SituacaoNcm, string> = {
    valido: "success",
    corrigido_auto: "info",
    corrigido_manual: "primary",
    corrigido_fornecedor: "secondary",
    invalido: "warning",
  };
  const COR_CONFIANCA: Record<Confianca, string> = {
    alta: "success",
    media: "info",
    baixa: "grey",
  };

  const { $toast } = useNuxtApp();
  const mainStore = useMainStore();
  const { loading } = storeToRefs(mainStore);

  const arquivo = ref<File | File[] | null>(null);
  const linhas = ref<Linha[]>([]);
  const versao = ref<VersaoNcm | null>(null);
  const base = ref<BaseFornecedores | null>(null);
  const filtroAtivo = ref<Filtro>("todos");

  const cabecalhos = [
    { title: "PRO_COD", key: "codigo", width: 80 },
    { title: "Produto", key: "nome" },
    { title: "NCM original", key: "ncmOriginal", width: 110 },
    { title: "Situação", key: "situacao", width: 170 },
    { title: "NCM final", key: "ncm", width: 170, sortable: false },
    { title: "Regra / descrição oficial", key: "detalhe", sortable: false },
    { title: "NCM do fornecedor", key: "fornecedor", sortable: false, minWidth: 320 },
  ];

  const total = computed(() => contarSituacoes(linhas.value));
  const totalFornecedor = computed(() => contarFornecedor(linhas.value));
  const filtros = computed(() => [
    { valor: "todos" as Filtro, rotulo: "Todos", cor: undefined, total: linhas.value.length },
    ...(Object.keys(ROTULO_SITUACAO) as SituacaoNcm[]).map((s) => ({
      valor: s as Filtro,
      rotulo: ROTULO_SITUACAO[s],
      cor: COR_SITUACAO[s],
      total: total.value[s],
    })),
  ]);
  const filtrosFornecedor = computed(() => [
    { valor: "diverge" as Filtro, rotulo: "Divergem", cor: "error", total: totalFornecedor.value.diverge },
    { valor: "confere" as Filtro, rotulo: "Conferem", cor: "success", total: totalFornecedor.value.confere },
  ]);
  const linhasFiltradas = computed(() => {
    const f = filtroAtivo.value;
    if (f === "todos") return linhas.value;
    if (f === "diverge" || f === "confere") {
      return linhas.value.filter((l) => compararFornecedor(l) === f);
    }
    return linhas.value.filter((l) => l.situacao === f);
  });
  const altaConfiancaPendentes = computed(() =>
    linhas.value.filter(
      (l) =>
        compararFornecedor(l) === "diverge" &&
        l.referencia?.confianca === "alta" &&
        l.referencia.vigente &&
        l.decisao === null,
    ),
  );

  async function processar() {
    const file = Array.isArray(arquivo.value) ? arquivo.value[0] : arquivo.value;
    linhas.value = [];
    versao.value = null;
    base.value = null;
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

      const referencias = await buscarReferencias(produtos);

      linhas.value = produtos.map((p, i) => ({
        linha: p.linha,
        codigo: p.codigo,
        nome: p.nome,
        ...aplicarResultado(resultados[i]),
        resultado: resultados[i],
        referencia: referencias[i] ?? null,
        decisao: null,
        anterior: null,
      }));
      if (totalFornecedor.value.diverge) filtroAtivo.value = "diverge";
      else if (total.value.invalido) filtroAtivo.value = "invalido";
    } catch (error: any) {
      $toast.error(error?.data?.message || "Não foi possível validar a planilha.");
    } finally {
      loading.value = false;
    }
  }

  // Sem a referência dos fornecedores a validação continua (só avisa)
  async function buscarReferencias(
    produtos: Array<{ nome: string; ref: string }>,
  ): Promise<Array<ReferenciaNcm | null>> {
    const referencias: Array<ReferenciaNcm | null> = [];
    try {
      for (const bloco of chunkArray(produtos, LOTE)) {
        const resposta = await $fetch<{
          base: BaseFornecedores;
          referencias: Array<ReferenciaNcm | null>;
        }>(ROUTES.api.ncmReferencias, {
          method: "POST",
          body: { produtos: bloco.map((p) => ({ nome: p.nome, ref: p.ref || null })) },
        });
        base.value = resposta.base;
        referencias.push(...resposta.referencias);
      }
      return referencias;
    } catch (error: any) {
      $toast.warning(
        error?.data?.message || "Não foi possível consultar a referência dos fornecedores.",
      );
      return [];
    }
  }

  function aplicarResultado(r: ResultadoNcm) {
    return {
      ncmOriginal: r.ncmOriginal,
      situacao: r.situacao as SituacaoNcm,
      ncm: r.ncm,
      regra: r.regra,
      caminho: r.caminho,
      ncmCliente: r.ncm,
      caminhoCliente: r.caminho,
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
      Object.assign(item, aplicarResultado(item.resultado), { decisao: null, anterior: null });
      return;
    }
    if (codigo === item.ncm) return;

    if (codigo.length !== 8) {
      $toast.error("Informe o NCM com 8 dígitos.");
      return;
    }

    // Correção automática escolhida de volta
    if (codigo === item.resultado.ncm) {
      Object.assign(item, aplicarResultado(item.resultado), { decisao: null, anterior: null });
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
        ncmCliente: codigo,
        caminhoCliente: caminho,
        decisao: null,
        anterior: null,
      });
    } catch (error: any) {
      $toast.error(error?.data?.message || `NCM ${codigo} não encontrado na tabela oficial.`);
    }
  }

  // Aceitar troca o NCM final pelo do fornecedor; manter (ou desfazer) volta
  // ao NCM do cliente. A divergência continua registrada no relatório
  function decidir(item: Linha, decisao: DecisaoFornecedor) {
    const ref = item.referencia;
    if (!ref) return;

    if (item.decisao === "aceito" && item.anterior) {
      Object.assign(item, {
        situacao: item.anterior.situacao,
        regra: item.anterior.regra,
        ncm: item.ncmCliente,
        caminho: item.caminhoCliente,
        anterior: null,
      });
    }

    if (decisao === "aceito") {
      if (!ref.vigente) {
        $toast.error(`O NCM ${ref.ncm} do fornecedor não existe na tabela vigente.`);
        return;
      }
      Object.assign(item, {
        anterior: { situacao: item.situacao, regra: item.regra },
        situacao: "corrigido_fornecedor",
        ncm: ref.ncm,
        caminho: ref.caminho,
        regra: `${REGRAS.fornecedor}: ${ref.fornecedorNome}`,
      });
    }
    item.decisao = decisao;
  }

  function aceitarAltaConfianca() {
    const lista = altaConfiancaPendentes.value;
    for (const l of lista) decidir(l, "aceito");
    $toast.success(`${lista.length} NCM(s) do fornecedor aceito(s).`);
  }

  async function gerarRelatorio() {
    if (!versao.value) return;
    const agora = new Date();
    const { resumo, produtos, divergencias, siafw } = montarRelatorio(
      linhas.value,
      versao.value,
      agora.toLocaleString("pt-BR"),
      base.value,
    );
    const carimbo = agora.toISOString().slice(0, 16).replace(/[-:T]/g, "");
    await writeXlsxFile([resumo, produtos, divergencias, siafw] as any, {
      sheets: ["Resumo", "Produtos", "Divergências com fornecedores", "Para o Siafw"],
      columns: [
        [{ width: 42 }, { width: 50 }],
        [
          { width: 10 }, { width: 45 }, { width: 14 }, { width: 26 }, { width: 12 }, { width: 40 },
          { width: 80 }, { width: 12 }, { width: 80 }, { width: 10 }, { width: 24 }, { width: 70 },
        ],
        [
          { width: 10 }, { width: 45 }, { width: 12 }, { width: 80 }, { width: 12 }, { width: 80 },
          { width: 45 }, { width: 20 }, { width: 35 }, { width: 16 }, { width: 10 }, { width: 20 },
          { width: 10 }, { width: 26 }, { width: 28 },
        ],
        [{ width: 10 }, { width: 12 }],
      ],
      fileName: `validacao-ncm-${carimbo}.xlsx`,
    });
  }
</script>
