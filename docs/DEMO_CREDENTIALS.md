# Credenciales de demostración

Datos ficticios creados por `pnpm db:seed` (solo para el jurado y pruebas; no son credenciales reales).

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@rosinelda.test` | `Rosi-Admin-Paila#2026` |
| Cajero | `cajero@rosinelda.test` | `Rosi-Caja-Paila#2026` |

Datos útiles para probar:

- Tarjeta rechazada: use una tarjeta cuyos últimos 4 dígitos sean `0000` (configurable en `settings.card_reject_last4`).
- Clientes ficticios: Consumidor final (`9999999999999`), cédula `1000000001` y RUC `1000000002001`.
- Insumos de prueba: **Café** está bajo el mínimo (alerta de stock bajo) y **Palitos** está en 0 (los "Helados de palo" no se pueden vender: sin stock).
