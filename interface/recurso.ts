// Contrato 3.0 com a API Firebird (api-fdb).
// inserir: só novos (código existente é erro) · atualizar: só existentes
// inserirOuAtualizar: novos e existentes · substituir: apaga a tabela e cadastra a planilha
export type ModoFdb = "inserir" | "atualizar" | "inserirOuAtualizar" | "substituir";

export interface RecursoFdb {
  recurso: string; // tabela do Siafw, ex. DSIAF006
  nome: string; // ex. produtos
  chave: string; // ex. PRO_COD
}

export interface ColunaFdb {
  nome: string;
  tipo: "inteiro" | "decimal" | "texto" | "data" | "timestamp" | "hora";
  tamanho?: number;
  obrigatoria: boolean;
  chave: boolean;
  // valor gravado pela API no cadastro quando a planilha não traz ou traz vazio
  padraoNoCadastro?: string;
}

export interface ContratoFdb extends RecursoFdb {
  colunas: ColunaFdb[];
}

// Erro (nada é gravado) ou aviso (grava, mas precisa ser conferido)
export interface OcorrenciaFdb {
  linha?: number;
  coluna?: string;
  valor?: unknown;
  motivo: string;
}

export interface OcorrenciasFdb {
  erros: OcorrenciaFdb[];
  totalErros: number;
  avisos: OcorrenciaFdb[];
  totalAvisos: number;
}

export interface ValidacaoFdb extends OcorrenciasFdb {
  valido: boolean;
  modo: ModoFdb;
  linhas: number;
  inserir?: number;
  alterar?: number;
  // substituir: quantos registros a tabela tem hoje (serão apagados)
  removerAtuais?: number;
}

export interface GravacaoFdb {
  total: number;
  inseridos: number;
  alterados: number;
  naoEncontrados?: number;
  removidos?: number;
  backup?: string | null;
  // nome do registro de auditoria (fica na máquina da API, em logs/auditoria)
  auditoria: string;
  avisos: OcorrenciaFdb[];
  totalAvisos: number;
}
