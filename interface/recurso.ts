// Contrato 3.0 com a API Firebird (api-fdb).
export type ModoFdb = "inserir" | "atualizar";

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
}
