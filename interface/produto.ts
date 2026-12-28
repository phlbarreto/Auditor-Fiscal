export interface Produto {
  codigo?: number;
  descricao?: string;
  ncm: string;
  cso?: number;
  cst?: string;
}
export interface BaseNcm {
  descricao: string;
  ncm: string;
}

export interface ProdutoCorrigidoNcm extends BaseNcm {
  codigo?: number;
  origemNcm?: string;
  rating?: number;
}
