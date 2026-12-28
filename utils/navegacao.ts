// Regras de navegação do cliente (middleware auth.global), em funções puras
// para poderem ser testadas sem o Nuxt

// "invalida": a API respondeu 401 (desloga); "indisponivel": qualquer outra
// falha (servidor fora do ar, rede), que não desloga quem já está logado
export type ResultadoSessao = "ok" | "invalida" | "indisponivel";

// Na navegação, a sessão é revalidada se a última validação tiver mais de
// 5 min (a revalidação também conta como atividade e renova a sessão de 12h)
export const INTERVALO_REVALIDACAO_MS = 5 * 60 * 1000;

// "Manter conectado": revalida a cada 10 min enquanto a aba está visível
export const INTERVALO_MANTER_SESSAO_MS = 10 * 60 * 1000;

export function precisaRevalidar({
  temUsuario,
  validadoEm,
  agora = Date.now(),
}: {
  temUsuario: boolean;
  validadoEm: number;
  agora?: number;
}): boolean {
  return !temUsuario || agora - validadoEm > INTERVALO_REVALIDACAO_MS;
}

// Só aceita caminhos internos ("/algo"); "//site.com", "/\site.com" e URLs
// absolutas levariam para fora do sistema (open redirect)
export function redirectSeguro(valor: unknown, padrao = "/"): string {
  if (typeof valor !== "string") return padrao;
  if (!valor.startsWith("/")) return padrao;
  if (valor.startsWith("//") || valor.startsWith("/\\")) return padrao;
  return valor;
}

export type DecisaoNavegacao =
  | { tipo: "seguir" }
  | { tipo: "redirecionar"; path: string; query?: Record<string, string> }
  | { tipo: "erro"; statusCode: 503 };

export function decidirNavegacao({
  publica,
  permissoes,
  usuario,
  resultado,
  estavaLogado,
  destino,
}: {
  publica: boolean;
  permissoes?: string[];
  usuario: { features: string[] } | null | undefined;
  resultado: ResultadoSessao;
  estavaLogado: boolean;
  destino: string;
}): DecisaoNavegacao {
  if (publica) return { tipo: "seguir" };

  // Estava logado e a sessão caiu (12h sem uso, logout em outra aba...)
  if (resultado === "invalida" && estavaLogado) {
    return {
      tipo: "redirecionar",
      path: "/",
      query: { redirect: destino, sessao: "expirada" },
    };
  }

  if (!usuario) {
    // Sem como saber se está logado: erro em vez de mandar para o login
    if (resultado === "indisponivel") return { tipo: "erro", statusCode: 503 };
    return { tipo: "redirecionar", path: "/", query: { redirect: destino } };
  }

  if (permissoes?.length && !permissoes.some((p) => usuario.features.includes(p))) {
    return { tipo: "redirecionar", path: "/" };
  }

  return { tipo: "seguir" };
}
