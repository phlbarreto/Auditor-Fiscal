// Primeiro passo do `npm run dev`: falha antes de subir o banco se o .env
// não existir ou estiver incompleto
import { arquivoDoArgv, exigirAmbiente } from "./ambiente.js";

const arquivo = arquivoDoArgv();
exigirAmbiente(arquivo);
console.log(`✔ ${arquivo} preenchido`);
