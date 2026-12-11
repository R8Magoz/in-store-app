# Design review screenshots — 2026-12-11

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone.
Filtered to screens starting with: 02-, 04-.

| File | State |
| --- | --- |
| `02-conteo--top-empty--phone.png` | Conteo v3 top: Obligatorios hoy with the counter, family labels, tinted compulsory cards, bottom bar |
| `02-conteo--mid-scroll-sticky--phone.png` | Conteo mid-scroll: only the app header and the bottom bar stay fixed |
| `02-conteo--opcionales--phone.png` | Opcionales divider with its line, then the optional products on white cards |
| `02-conteo--nombre-largo-pan--phone.png` | Card with a long name (Pan de masa madre): Antes top right, the name wraps under itself, supplier below |
| `02-conteo--nombre-largo-tomaquet--phone.png` | Card with a long name (Tomàquet de penjar): Antes top right, the name wraps under itself, supplier below |
| `02-conteo--pending-ultimo-bar--phone.png` | Card v3, nothing typed: the field starts at Antes, the bar follows it, Valor inusual only when it applies |
| `02-conteo--tarjeta-v2--phone.png` | Card v3 with a typed value: Antes beside the name, 96px field, 52 by 48 tinted − and +, bar with Mín. and Máx., no status text |
| `02-conteo--tarjeta-v2--tablet-p.png` | Card v2 at 768px (tablet portrait) |
| `02-conteo--top--tablet-p.png` | Conteo at 768px (tablet portrait), first screen |
| `02-conteo--pending-sin-registro--phone.png` | Card with Antes "Sin dato" and no Mínimo (Aceite para freír) |
| `02-conteo--invalid-input--phone.png` | Field invalid input error on Guardar |
| `02-conteo--saved-card--phone.png` | Saved line: photo, name, supplier, Guardado 4 kg and Cambiar |
| `02-conteo--saved-line-in-list--phone.png` | A saved line among the open cards |
| `02-conteo--offline-banner-2-pending--phone.png` | Offline line inside the bottom bar (2 pending saves) |
| `02-conteo--offline-pendiente-card--phone.png` | Offline collapsed card with Pendiente de enviar |
| `02-conteo--unsaved-changes-dialog--phone.png` | Leave dialog: Tienes 1 producto sin guardar, the list, Guardar y salir, Seguir contando, Salir sin guardar |
| `02-conteo--all-saved--phone.png` | All compulsory saved: Obligatorios completos in green, Revisar y enviar |
| `02-conteo--all-saved-barra--phone.png` | Bottom bar at Obligatorios completos (viewport) |
| `04-conteo-enviado--confirmation--phone.png` | Conteo after sending: Conteo enviado, Por Ana García, hoy a las HH:MM, Corregir conteo; no Empezar conteo |
| `02-conteo--aviso-sesion-anterior--phone.png` | Open count from a previous day: full-page notice (Empezar el conteo de hoy / Enviar el del …) |
| `02-conteo--sesion-anterior--phone.png` | Inside an old session: title "Conteo del <día>", subtitle "Sin enviar, hoy es <hoy>" |
| `04-conteo-sin-enviar--empezado-hoy--phone.png` | After Empezar el conteo de hoy: new count for today |
| `02-conteo--dialog-descartar-correcciones--phone.png` | Reopened count from a previous day: confirm discarding unsent corrections |

## Copiar tabla (sample, Panel)

```
Producto	Cantidad	Unidad
Croissant	1	Caja de 30 ud
Harina de fuerza	1	Saco de 25 kg
Stracciatella	25	Tarrinas de 500 g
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
- Panel: 21 daily counts for 3 products, delivery days for 1 suppliers, one Hecho with nothing risen, an open count from 2 h 10 min ago
- Sample Excel: 13-ajustes-exportar--muestra-31-dias.xlsx ("Solana conteos 11 nov a 11 dic 2026.xlsx")
- Sample Excel: 13-ajustes-exportar--muestra-60-dias.xlsx ("Solana conteos 13 oct a 11 dic 2026.xlsx")

## Gaps / not captured

- None.

## Zip

`/home/runner/work/in-store-app/in-store-app/solana-stock-pro/screenshots-review-2026-12-11.zip`

