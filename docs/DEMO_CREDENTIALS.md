# Credenciales de demostración

Datos ficticios creados por `pnpm db:seed` (solo para el jurado y pruebas; no son credenciales reales).

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@rosinelda.test` | `Rosi-Admin-Paila#2026` |
| Cajero | `cajero@rosinelda.test` | `Rosi-Caja-Paila#2026` |

Datos útiles para probar:

- Tarjeta rechazada: use una tarjeta cuyos últimos 4 dígitos sean `0000` (configurable en `settings.card_reject_last4`).
- Clientes ficticios: Consumidor final (`9999999999999`), cédula `1000000001` y RUC `1000000002001`.
- Clientes ficticios del programa de puntos (cédulas de demostración; búscalos por cédula en el POS): `1000000101` Camila Andrade (9 de 10: a una compra del premio), `1000000102` Mateo Cevallos (10 de 10: **helado gratis disponible**), `1000000103` Valentina Morales (ya canjeó un premio), `1000000104` Sebastián Torres (3) y `1000000105` Daniela Pazmiño (6).
- Insumos de prueba (con el historial demo cargado): **Café**, **Fresas** y **Maracuyá** están bajo el mínimo (alerta de stock bajo y reposición sugerida) y **Palitos** está agotado (0 tras un conteo físico): los "Helados de palo" aparecen agotados en el POS y no se pueden vender.
- Reiniciar los datos de demostración desde cero (stock inicial fechado 15 días atrás, antes del periodo demo de 14 días):

  ```bash
  pnpm db:seed --reset --backdate-days 15 && pnpm tsx scripts/ensure-settings.ts && pnpm tsx scripts/apply-photos.ts && pnpm db:seed-demo-sales
  ```

Nota: contra una base remota (Turso), `--reset` aborta con código 1 salvo que se agregue `--allow-remote` (uso remoto explícito); el comando local no cambia.
