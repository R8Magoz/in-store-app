# Design review screenshots — 2026-12-10

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Filtered to screens starting with: 14-, 16-.

| File | State |
| --- | --- |
| `16-cabecera-textos--revisar-antes--phone.png` | Revisar: previous value reads "antes: N kg" |
| `16-cabecera-textos--revisar-antes--tablet-p.png` | Revisar: previous value reads "antes: N kg" |
| `16-cabecera-textos--revisar-antes--tablet-l.png` | Revisar: previous value reads "antes: N kg" |
| `16-cabecera-textos--revisar-antes--laptop.png` | Revisar: previous value reads "antes: N kg" |
| `16-cabecera-textos--historial-cambios--phone.png` | Historial "Cambios desde el conteo anterior": phone line reads "de X a Y kg", wide layout in columns |
| `16-cabecera-textos--historial-cambios--tablet-p.png` | Historial "Cambios desde el conteo anterior": phone line reads "de X a Y kg", wide layout in columns |
| `16-cabecera-textos--historial-cambios--tablet-l.png` | Historial "Cambios desde el conteo anterior": phone line reads "de X a Y kg", wide layout in columns |
| `16-cabecera-textos--historial-cambios--laptop.png` | Historial "Cambios desde el conteo anterior": phone line reads "de X a Y kg", wide layout in columns |
| `14-cerrar-sesion--confirm-dialog--phone.png` | Cerrar sesión confirmation Dialog (title, Cancelar, Cerrar sesión) |
| `14-cerrar-sesion--confirm-dialog--tablet-p.png` | Cerrar sesión confirmation Dialog (title, Cancelar, Cerrar sesión) |
| `14-cerrar-sesion--confirm-dialog--tablet-l.png` | Cerrar sesión confirmation Dialog (title, Cancelar, Cerrar sesión) |
| `14-cerrar-sesion--confirm-dialog--laptop.png` | Cerrar sesión confirmation Dialog (title, Cancelar, Cerrar sesión) |
| `16-cabecera-textos--conteo-cabecera--phone.png` | Conteo header: logo 36px (32px on phone) aligned with the title, gear 44×44 aligned with the cards |
| `16-cabecera-textos--conteo-cabecera--tablet-p.png` | Conteo header: logo 36px (32px on phone) aligned with the title, gear 44×44 aligned with the cards |
| `16-cabecera-textos--conteo-cabecera--tablet-l.png` | Conteo header: logo 36px (32px on phone) aligned with the title, gear 44×44 aligned with the cards |
| `16-cabecera-textos--conteo-cabecera--laptop.png` | Conteo header: logo 36px (32px on phone) aligned with the title, gear 44×44 aligned with the cards |
| `16-cabecera-textos--ajustes-modo-encargado--phone.png` | Ajustes header in Modo encargado: "Ajustes" / "Modo encargado: {nombre}, N min", Volver al conteo |
| `16-cabecera-textos--ajustes-modo-encargado--tablet-p.png` | Ajustes header in Modo encargado: "Ajustes" / "Modo encargado: {nombre}, N min", Volver al conteo |
| `16-cabecera-textos--ajustes-modo-encargado--tablet-l.png` | Ajustes header in Modo encargado: "Ajustes" / "Modo encargado: {nombre}, N min", Volver al conteo |
| `16-cabecera-textos--ajustes-modo-encargado--laptop.png` | Ajustes header in Modo encargado: "Ajustes" / "Modo encargado: {nombre}, N min", Volver al conteo |
| `16-cabecera-textos--menu-sesion-abierto--phone.png` | Ajustes session menu open (phone): last item "Cerrar sesión" |
| `16-cabecera-textos--dialogo-cerrar-sesion--phone.png` | Cerrar sesión dialog opened from the phone menu |
| `16-cabecera-textos--ajustes-admin--phone.png` | Ajustes header for an admin: "Ajustes" / name, Volver al conteo |
| `16-cabecera-textos--ajustes-admin--tablet-p.png` | Ajustes header for an admin: "Ajustes" / name, Volver al conteo |
| `16-cabecera-textos--ajustes-admin--tablet-l.png` | Ajustes header for an admin: "Ajustes" / name, Volver al conteo |
| `16-cabecera-textos--ajustes-admin--laptop.png` | Ajustes header for an admin: "Ajustes" / name, Volver al conteo |

## Copiar lista (sample)

```
Hola, pedido de Solana (Vilanova): • 1 caja de 30 croissant • 1 saco de 25 kg de harina de fuerza • 8 tarrinas de 500 g de stracciatella. Gracias.
```


## Seed

- Daily Conteo products: 12 real menu-v4 names.
- Employees: Ana García, Marc López, Clara Ruiz.
- Store name: Solana (Vilanova) for Copiar lista.
- Supplier contact: Almazara catalana / B-Grup (Laura Vidal, phone/WhatsApp/email).
- Absorber candidate: Asentador Mercabarna → Almazara catalana / B-Grup.
- Preferred packs on Harina/Stracciatella/Croissant → Almazara catalana / B-Grup.
- Three closed counts; one Corregido with count_corrections.
- Excluded “Aceite para freír” from history for Sin registro anterior.
- Inactive product for Inactivos tab: Aceituna negra

## Gaps / not captured

- None.

## Zip

`/home/runner/work/in-store-app/in-store-app/solana-stock-pro/screenshots-review-2026-12-10.zip`

