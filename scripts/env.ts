// Importar PRIMERO en los scripts: carga .env.local (si existe) antes de crear el cliente de BD.
try {
  process.loadEnvFile(".env.local");
} catch {
  // sin .env.local: se usan las variables del entorno o file:./local.db
}
