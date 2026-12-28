export const apiBase = "/api/v1";
const apiFDBUrl = "http://localhost:2610";
// Versão do contrato com a API Firebird (VERSAO_CONTRATO em api-fdb/src/contrato.ts).
// As colunas aceitas por tabela vêm da própria API (GET /recursos/:recurso).
export const apiFdbCurrentVersion = "3.0.0";

export const ROUTES = {
  api: {
    createUser: `${apiBase}/users`,
    login: `${apiBase}/login`,
    logout: `${apiBase}/logout`,
    fetchUser: `${apiBase}/user`,
    produtos: `${apiBase}/produtos`,
    apiFDBStatus: `${apiBase}/fdb/status`,
    ncmValidar: `${apiBase}/ncm/validar`,
    ncm: `${apiBase}/ncm`,
    ncmReferencias: `${apiBase}/ncm/referencias`,
    nfeImportar: `${apiBase}/nfe/importar`,
    nfeResumo: `${apiBase}/nfe/resumo`,
    stAnexo: `${apiBase}/st/anexo`,
    ibsCbsTabelas: `${apiBase}/ibs-cbs/tabelas`,
  },
  app: {
    icms: "/corrigir-icms",
    ibsCbs: "/classificar-ibs-cbs",
    ncm: "/corrigir-ncm",
    validarNcm: "/validar-ncm",
    xml: "/importar-xml",
    atualizarRecurso: "/siafw/atualizar",
    inserirRecurso: "/siafw/cadastrar",
  },
  apiFDB: {
    status: `${apiFDBUrl}/status`,
    recursos: `${apiFDBUrl}/recursos`,
  },
};

// Permissões (coluna users.features)
export const PERMISSOES = {
  // Administração do site: cadastrar usuários
  admSite: "adm_site",
  // Ferramentas fiscais: corrigir ICMS, corrigir NCM e importar XML
  fiscal: "fiscal",
} as const;
