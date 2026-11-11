// Leitura da Tabela NCM vigente publicada pelo Siscomex (JSON). JS puro:
// usado pelo script de importação (node) e testado no vitest.
//
// Formato: { Data_Ultima_Atualizacao_NCM, Ato, Nomenclaturas: [{ Codigo
// "0101.21.00", Descricao, Data_Inicio "dd/mm/aaaa", Data_Fim, Tipo_Ato_Ini,
// Numero_Ato_Ini, Ano_Ato_Ini }] }. A tabela é hierárquica (2, 4, 5, 6, 7 e
// 8 dígitos) e só os códigos de 8 dígitos vão no produto. Muitas folhas se
// chamam apenas "-- Outros": o texto útil é o caminho completo da hierarquia.

const NIVEIS = [2, 4, 5, 6, 7, 8];

export const soDigitos = (valor) => String(valor ?? "").replace(/\D/g, "");

// "dd/mm/aaaa" → "aaaa-mm-dd"
export function dataIso(dataBr) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(dataBr ?? "").trim());
  if (!m) throw new Error(`Data inválida na tabela NCM: ${dataBr}`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

// "-- Reprodutores de raça pura" → "Reprodutores de raça pura"
export function limparDescricao(descricao) {
  return String(descricao ?? "")
    .replace(/^[\s-]+/, "")
    .replace(/[\s:]+$/, "")
    .trim();
}

export function lerTabelaNcm(conteudo) {
  const json =
    typeof conteudo === "string"
      ? JSON.parse(conteudo.replace(/^﻿/, ""))
      : conteudo;

  if (!json || !Array.isArray(json.Nomenclaturas) || !json.Nomenclaturas.length) {
    throw new Error("Arquivo não parece a Tabela NCM do Siscomex (sem Nomenclaturas)");
  }

  const porCodigo = new Map(
    json.Nomenclaturas.map((n) => [soDigitos(n.Codigo), n]),
  );

  const itens = json.Nomenclaturas.map((n) => {
    const codigo = soDigitos(n.Codigo);
    if (!NIVEIS.includes(codigo.length)) {
      throw new Error(`Código NCM com tamanho inesperado: ${n.Codigo}`);
    }
    const caminho = NIVEIS.filter((t) => t <= codigo.length)
      .map((t) => porCodigo.get(codigo.slice(0, t)))
      .filter(Boolean)
      .map((pai) => limparDescricao(pai.Descricao))
      .join(" > ");

    return {
      codigo,
      codigoFormatado: String(n.Codigo).trim(),
      nivel: codigo.length,
      descricao: limparDescricao(n.Descricao),
      caminho,
      dataInicio: dataIso(n.Data_Inicio),
      dataFim: dataIso(n.Data_Fim),
      ato: [n.Tipo_Ato_Ini, n.Numero_Ato_Ini && `${n.Numero_Ato_Ini}/${n.Ano_Ato_Ini}`]
        .filter(Boolean)
        .join(" "),
    };
  });

  return {
    vigencia: String(json.Data_Ultima_Atualizacao_NCM ?? "").trim(),
    ato: String(json.Ato ?? "").trim(),
    itens,
  };
}
