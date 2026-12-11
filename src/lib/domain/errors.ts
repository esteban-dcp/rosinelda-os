/**
 * Error de dominio del punto de venta. `code` es estable (para la UI y los
 * tests); `message` está en español y es apto para mostrar al usuario.
 * Los mensajes NUNCA incluyen datos sensibles (p. ej. números de tarjeta).
 */
export class DomainError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}
