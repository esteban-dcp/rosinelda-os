# Credenciales de demostración

Datos ficticios creados por `pnpm db:seed` (solo para el jurado y pruebas; no son credenciales reales).

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@rosinelda.test` | `Rosi-Admin-Paila#2026` |
| Cajero | `cajero@rosinelda.test` | `Rosi-Caja-Paila#2026` |

Datos útiles para probar:

- Tarjeta rechazada: use una tarjeta cuyos últimos 4 dígitos sean `0000` (configurable en `settings.card_reject_last4`).
- Clientes ficticios: Consumidor final (`9999999999999`), cédula `1000000001` y RUC `1000000002001`.
- Insumos de prueba (con el historial demo cargado): **Café**, **Fresas** y **Maracuyá** están bajo el mínimo (alerta de stock bajo y reposición sugerida) y **Palitos** está agotado (0 tras un conteo físico): los "Helados de palo" aparecen agotados en el POS y no se pueden vender.
- Reiniciar los datos de demostración desde cero (stock inicial fechado 15 días atrás, antes del periodo demo de 14 días):

  ```bash
  pnpm db:seed --reset --backdate-days 15 && pnpm tsx scripts/ensure-settings.ts && pnpm tsx scripts/apply-photos.ts && pnpm db:seed-demo-sales
  ```
