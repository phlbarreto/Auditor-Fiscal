export interface NewUser {
  name: string;
  email: string;
  hashedPassword: string;
}

export interface Credenciais {
  email: string;
  password: string;
}

// Linha da tabela users
export interface RegisteredUser {
  id: string;
  name: string;
  email: string;
  password: string;
  features: string[];
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  features: string[];
}
