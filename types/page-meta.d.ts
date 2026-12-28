// Metadados de página usados pelo middleware auth.global
declare module "#app" {
  interface PageMeta {
    // Página acessível sem login (o padrão é exigir login)
    publica?: boolean;
    // Exige ao menos uma destas permissões (users.features)
    permissao?: string[];
  }
}

export {};
