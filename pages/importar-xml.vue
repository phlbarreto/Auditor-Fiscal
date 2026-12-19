<template>
  <v-container>
    <div class="mx-4 my-6">
      <v-card>
        <v-card-title>Importar XML de NF-e</v-card-title>
        <v-card-item>
          <p>
            Lê os XMLs das notas de <strong>entrada</strong> do cliente e guarda
            os produtos dos fornecedores (código, EAN, descrição, NCM, CFOP e
            CST) na base de referência. O NCM informado pelo fornecedor serve
            para conferir o cadastro do cliente.
          </p>
          <p class="text-body-2 text-medium-emphasis mt-2">
            Só NF-e modelo 55 autorizadas (com protocolo). Eventos, notas
            emitidas pelo próprio cliente e notas repetidas são descartados.
            Reimportar o mesmo XML não duplica nada (e completa o CST e o cClassTrib do IBS/CBS de notas gravadas antes dessa leitura).
          </p>
        </v-card-item>

        <v-card-text v-if="base" class="pt-0">
          <v-alert variant="tonal" density="compact" type="info" icon="mdi-database">
            Na base: <strong>{{ base.notas }}</strong> notas,
            <strong>{{ base.itens }}</strong> itens,
            <strong>{{ base.fornecedores }}</strong> fornecedores,
            <strong>{{ base.ncms }}</strong> NCMs distintos
            <span v-if="base.clientes">
              · {{ base.clientes }} cliente{{ base.clientes > 1 ? "s" : "" }}</span
            >
            <span v-if="base.primeiraEmissao">
              · emissões de {{ data(base.primeiraEmissao) }} a
              {{ data(base.ultimaEmissao) }}</span
            >
          </v-alert>
        </v-card-text>

        <div class="w-[97%] mx-auto pb-2">
          <v-file-input
            v-model="arquivos"
            label="XMLs das NF-e (selecione vários)"
            accept=".xml"
            multiple
            variant="outlined"
            density="compact"
            prepend-icon="mdi-file-code"
            :disabled="processando"
            @update:model-value="ler">
            <template #selection="{ fileNames }">
              {{ fileNames.length }} arquivo{{ fileNames.length > 1 ? "s" : "" }}
            </template>
          </v-file-input>
        </div>

        <v-card-text v-if="processando" class="pt-0">
          <div class="text-body-2 mb-1">{{ etapa }}</div>
          <v-progress-linear :model-value="progresso" color="primary" height="6" rounded />
        </v-card-text>
      </v-card>

      <template v-if="lidos">
        <v-card class="my-4">
          <v-card-text>
            <div class="d-flex flex-wrap ga-2 mb-4">
              <v-chip v-for="c in contadores" :key="c.rotulo" :color="c.cor" variant="tonal">
                {{ c.rotulo }}: <strong class="ml-1">{{ c.valor }}</strong>
              </v-chip>
            </div>

            <v-select
              v-if="destinatarios.length"
              v-model="cliente"
              :items="destinatarios"
              item-value="documento"
              :item-title="rotuloDestinatario"
              label="CNPJ do cliente (destinatário das notas de entrada)"
              variant="outlined"
              density="compact"
              hint="Detectado como o destinatário mais frequente. Só as notas destinadas a ele são salvas."
              persistent-hint />

            <v-expansion-panels v-if="descartes.length" class="mt-4" variant="accordion">
              <v-expansion-panel>
                <v-expansion-panel-title>
                  {{ descartes.length }} arquivo(s) ou nota(s) fora da importação
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <v-data-table
                    :headers="[
                      { title: 'Arquivo / nota', key: 'origem' },
                      { title: 'Motivo', key: 'motivo' },
                    ]"
                    :items="descartes"
                    density="compact"
                    :items-per-page="10" />
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </v-card-text>
        </v-card>

        <v-card v-if="itens.length">
          <v-card-text class="pb-0">
            <v-text-field
              v-model="busca"
              label="Buscar (fornecedor, código, EAN, descrição, NCM)"
              prepend-inner-icon="mdi-magnify"
              variant="outlined"
              density="compact"
              clearable
              hide-details />
          </v-card-text>
          <v-data-table
            :headers="cabecalhos"
            :items="itens"
            :search="busca ?? undefined"
            item-value="id"
            density="compact"
            :items-per-page="25">
            <template #item.ncm="{ item }">
              <span>{{ item.ncm }}</span>
              <v-tooltip
                v-if="ncmForaDaTabela(item.ncm)"
                text="NCM inexistente ou fora de vigência na Tabela NCM oficial">
                <template #activator="{ props }">
                  <v-chip v-bind="props" size="x-small" color="warning" class="ml-1">
                    fora da tabela
                  </v-chip>
                </template>
              </v-tooltip>
            </template>
          </v-data-table>
        </v-card>

        <v-alert
          v-if="totalForaDaTabela"
          type="warning"
          variant="tonal"
          class="my-4"
          :text="`${totalForaDaTabela} item(ns) com NCM que não existe na tabela vigente: o fornecedor também erra. Eles são salvos, mas não servem de referência.`" />

        <div v-if="entradas.length" class="d-flex ga-4 my-4">
          <v-btn
            color="success"
            class="flex-grow-1"
            :loading="salvando"
            :disabled="processando"
            @click="salvar">
            Salvar {{ entradas.length }} nota{{ entradas.length > 1 ? "s" : "" }} no banco
          </v-btn>
          <v-btn variant="outlined" :disabled="processando" @click="gerarExcel">
            Gerar Excel
          </v-btn>
        </div>
      </template>
    </div>
  </v-container>
</template>

<script setup lang="ts">
  import writeXlsxFile from "write-excel-file";
  import type { Destinatario, NotaNfe } from "~/utils/nfe";
  import type { ResultadoNcm } from "~/utils/ncm";

  definePageMeta({
    permissao: ["fiscal"], // PERMISSOES.fiscal
  });

  interface ResumoBase {
    notas: number;
    itens: number;
    fornecedores: number;
    clientes: number;
    ncms: number;
    primeiraEmissao: string | null;
    ultimaEmissao: string | null;
  }

  // Arquivos lidos por vez (o navegador não trava com milhares de XMLs)
  const LEITURA_POR_VEZ = 25;
  // Notas por requisição ao salvar
  const NOTAS_POR_ENVIO = 100;

  const { $toast } = useNuxtApp();

  const arquivos = ref<File[]>([]);
  const processando = ref(false);
  const salvando = ref(false);
  const etapa = ref("");
  const progresso = ref(0);

  const lidos = ref(0);
  const notas = ref<NotaNfe[]>([]);
  const ignorados = ref<Array<{ origem: string; motivo: string }>>([]);
  const duplicadas = ref(0);
  const cliente = ref<string | null>(null);
  const situacaoNcm = ref(new Map<string, ResultadoNcm["situacao"]>());
  const busca = ref<string | null>("");
  const base = ref<ResumoBase | null>(null);

  const cabecalhos = [
    { title: "Fornecedor", key: "fornecedor" },
    { title: "Código", key: "codigo", width: 120 },
    { title: "EAN", key: "gtin", width: 140 },
    { title: "Descrição", key: "descricao" },
    { title: "NCM", key: "ncm", width: 170 },
    { title: "CFOP", key: "cfop", width: 70 },
    { title: "CST", key: "cstIcms", width: 60 },
    { title: "cClassTrib", key: "cClassTrib", width: 90 },
  ];

  const destinatarios = computed(() => listarDestinatarios(notas.value));
  const separacao = computed(() =>
    cliente.value
      ? separarDoCliente(notas.value, cliente.value)
      : { entradas: [], descartadas: [] },
  );
  const entradas = computed(() => separacao.value.entradas);

  const itens = computed(() =>
    entradas.value.flatMap((n) =>
      n.itens.map((i) => ({
        id: `${n.chave}-${i.nItem}`,
        fornecedor: n.emitente.nome,
        ...i,
      })),
    ),
  );

  const descartes = computed(() => [
    ...ignorados.value,
    ...separacao.value.descartadas.map(({ nota, motivo }) => ({
      origem: `NF ${nota.numero}/${nota.serie} — ${nota.emitente.nome}`,
      motivo,
    })),
  ]);

  const ncmForaDaTabela = (ncm: string) => {
    const s = situacaoNcm.value.get(ncm);
    return s !== undefined && s !== "valido";
  };
  const totalForaDaTabela = computed(
    () => itens.value.filter((i) => ncmForaDaTabela(i.ncm)).length,
  );

  const contadores = computed(() => [
    { rotulo: "Arquivos", valor: lidos.value, cor: undefined },
    { rotulo: "NF-e válidas", valor: notas.value.length, cor: "info" },
    { rotulo: "Entradas do cliente", valor: entradas.value.length, cor: "success" },
    { rotulo: "Itens", valor: itens.value.length, cor: "success" },
    {
      rotulo: "Fornecedores",
      valor: new Set(entradas.value.map((n) => n.emitente.documento)).size,
      cor: "success",
    },
    { rotulo: "Repetidas no lote", valor: duplicadas.value, cor: duplicadas.value ? "warning" : undefined },
    { rotulo: "Ignorados", valor: ignorados.value.length, cor: ignorados.value.length ? "warning" : undefined },
  ]);

  const rotuloDestinatario = (d: Destinatario) =>
    `${formatarDocumento(d.documento)} — ${d.nome ?? "sem nome"} (${d.notas} nota${d.notas > 1 ? "s" : ""})`;

  const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");

  async function carregarBase() {
    try {
      base.value = await $fetch<ResumoBase>(ROUTES.api.nfeResumo);
    } catch {
      base.value = null;
    }
  }
  onMounted(carregarBase);

  function limpar() {
    lidos.value = 0;
    notas.value = [];
    ignorados.value = [];
    duplicadas.value = 0;
    cliente.value = null;
    situacaoNcm.value = new Map();
    busca.value = "";
  }

  async function ler() {
    limpar();
    const lista = arquivos.value ?? [];
    if (!lista.length) return;

    processando.value = true;
    try {
      const porChave = new Map<string, NotaNfe>();
      for (let i = 0; i < lista.length; i += LEITURA_POR_VEZ) {
        etapa.value = `Lendo arquivos (${i} de ${lista.length})...`;
        progresso.value = (i / lista.length) * 100;
        const bloco = lista.slice(i, i + LEITURA_POR_VEZ);
        const conteudos = await Promise.all(
          bloco.map((f) => f.text().catch(() => null)),
        );
        bloco.forEach((arquivo, j) => {
          const conteudo = conteudos[j];
          const leitura = conteudo === null
            ? { ok: false as const, motivo: "Não foi possível ler o arquivo" }
            : lerNfe(conteudo);
          if (!leitura.ok) {
            ignorados.value.push({ origem: arquivo.name, motivo: leitura.motivo });
          } else if (porChave.has(leitura.nota.chave)) {
            duplicadas.value++;
          } else {
            porChave.set(leitura.nota.chave, leitura.nota);
          }
        });
      }
      lidos.value = lista.length;
      notas.value = [...porChave.values()];
      cliente.value = destinatarios.value[0]?.documento ?? null;

      if (!notas.value.length) {
        $toast.warning("Nenhuma NF-e válida entre os arquivos.");
        return;
      }

      etapa.value = "Conferindo os NCMs na Tabela NCM oficial...";
      progresso.value = 100;
      await conferirNcms();
    } finally {
      processando.value = false;
    }
  }

  async function conferirNcms() {
    const ncms = [...new Set(notas.value.flatMap((n) => n.itens.map((i) => i.ncm)))];
    const mapa = new Map<string, ResultadoNcm["situacao"]>();
    try {
      for (const bloco of chunkArray(ncms, 5000)) {
        const { resultados } = await $fetch<{ resultados: ResultadoNcm[] }>(
          ROUTES.api.ncmValidar,
          { method: "POST", body: { produtos: bloco.map((ncm) => ({ ncm })) } },
        );
        bloco.forEach((ncm, i) => mapa.set(ncm, resultados[i].situacao));
      }
      situacaoNcm.value = mapa;
    } catch (error: any) {
      $toast.warning(
        error?.data?.message || "Não foi possível conferir os NCMs na tabela oficial.",
      );
    }
  }

  async function salvar() {
    const lote = entradas.value;
    if (!lote.length) return;

    salvando.value = true;
    processando.value = true;
    const total = { novas: 0, existentes: 0, itens: 0, atualizados: 0 };
    let enviadas = 0;
    try {
      for (const bloco of chunkArray(lote, NOTAS_POR_ENVIO)) {
        etapa.value = `Salvando notas (${enviadas} de ${lote.length})...`;
        progresso.value = (enviadas / lote.length) * 100;
        const r = await $fetch<typeof total>(ROUTES.api.nfeImportar, {
          method: "POST",
          body: { notas: bloco },
        });
        total.novas += r.novas;
        total.existentes += r.existentes;
        total.itens += r.itens;
        total.atualizados += r.atualizados ?? 0;
        enviadas += bloco.length;
      }
      $toast.success(
        `${total.novas} nota(s) nova(s) com ${total.itens} itens; ${total.existentes} já estava(m) na base.` +
          (total.atualizados
            ? ` ${total.atualizados} item(ns) já gravado(s) ganharam o CST/cClassTrib do IBS/CBS.`
            : ""),
      );
    } catch (error: any) {
      const erros = error?.data?.data?.erros;
      const detalhe = typeof erros === "string" ? erros.split("\n").slice(0, 2).join(" ") : null;
      $toast.error(
        `${error?.data?.message || "Não foi possível salvar as notas."}` +
          (detalhe ? ` (${detalhe})` : "") +
          (enviadas ? ` ${enviadas} nota(s) já foram salvas.` : ""),
      );
    } finally {
      salvando.value = false;
      processando.value = false;
      await carregarBase();
    }
  }

  async function gerarExcel() {
    const carimbo = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    await writeXlsxFile(montarPlanilhaItens(entradas.value) as any, {
      columns: [
        { width: 20 }, { width: 40 }, { width: 12 }, { width: 11 }, { width: 18 },
        { width: 15 }, { width: 55 }, { width: 10 }, { width: 9 }, { width: 6 },
        { width: 8 }, { width: 7 }, { width: 10 },
      ],
      fileName: `produtos-fornecedores-${carimbo}.xlsx`,
    });
  }
</script>
