# Design review screenshots — 2026-12-11

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 02-, 05-, 06-, 07-, 20-.

| File | State |
| --- | --- |
| `02-conteo--top-empty--phone.png` | Conteo top: compulsory products first, optional collapsed per family, bottom bar |
| `02-conteo--top-empty--laptop.png` | Conteo top: compulsory products first, optional collapsed per family, bottom bar |
| `02-conteo--mid-scroll-sticky--phone.png` | Conteo mid-scroll: only the app header and the bottom bar stay fixed |
| `02-conteo--mid-scroll-sticky--laptop.png` | Conteo mid-scroll: only the app header and the bottom bar stay fixed |
| `02-conteo--opcionales-abiertos--phone.png` | Optional products expanded under their family (muted name, Opcional on the info line) |
| `02-conteo--opcionales-abiertos--laptop.png` | Optional products expanded under their family (muted name, Opcional on the info line) |
| `02-conteo--pending-ultimo-bar--phone.png` | Card: Antes and Mínimo pairs, bar in the status colour with "En rotura" as plain text, field labelled Ahora |
| `02-conteo--pending-ultimo-bar--laptop.png` | Card: Antes and Mínimo pairs, bar in the status colour with "En rotura" as plain text, field labelled Ahora |
| `02-conteo--pending-sin-registro--phone.png` | Card with Antes "Sin dato" and no Mínimo (Aceite para freír) |
| `02-conteo--pending-sin-registro--laptop.png` | Card with Antes "Sin dato" and no Mínimo (Aceite para freír) |
| `02-conteo--invalid-input--phone.png` | Field invalid input error on Guardar |
| `02-conteo--invalid-input--laptop.png` | Field invalid input error on Guardar |
| `02-conteo--saved-card--phone.png` | Saved card: Antes, Ahora and Mínimo pairs, Guardado as plain text, Editar |
| `02-conteo--saved-card--laptop.png` | Saved card: Antes, Ahora and Mínimo pairs, Guardado as plain text, Editar |
| `02-conteo--offline-banner-2-pending--phone.png` | Offline line inside the bottom bar (2 pending saves) |
| `02-conteo--offline-banner-2-pending--laptop.png` | Offline line inside the bottom bar (2 pending saves) |
| `02-conteo--offline-pendiente-card--phone.png` | Offline collapsed card with Pendiente de enviar |
| `02-conteo--offline-pendiente-card--laptop.png` | Offline collapsed card with Pendiente de enviar |
| `02-conteo--unsaved-changes-dialog--phone.png` | Unsaved-changes leave dialog |
| `02-conteo--unsaved-changes-dialog--laptop.png` | Unsaved-changes leave dialog |
| `02-conteo--all-saved--phone.png` | All compulsory saved, optional still collapsed: Todo listo, Revisar y enviar enabled |
| `02-conteo--all-saved--laptop.png` | All compulsory saved, optional still collapsed: Todo listo, Revisar y enviar enabled |
| `02-conteo--all-saved-barra--phone.png` | Bottom bar at Todo listo (viewport) |
| `02-conteo--all-saved-barra--laptop.png` | Bottom bar at Todo listo (viewport) |
| `02-conteo--aviso-sesion-anterior--phone.png` | Open count from a previous day: full-page notice (Empezar el conteo de hoy / Enviar el del …) |
| `02-conteo--aviso-sesion-anterior--laptop.png` | Open count from a previous day: full-page notice (Empezar el conteo de hoy / Enviar el del …) |
| `02-conteo--sesion-anterior--phone.png` | Inside an old session: title "Conteo del <día>", subtitle "Sin enviar, hoy es <hoy>" |
| `02-conteo--sesion-anterior--laptop.png` | Inside an old session: title "Conteo del <día>", subtitle "Sin enviar, hoy es <hoy>" |
| `02-conteo--dialog-descartar-correcciones--phone.png` | Reopened count from a previous day: confirm discarding unsent corrections |
| `02-conteo--dialog-descartar-correcciones--laptop.png` | Reopened count from a previous day: confirm discarding unsent corrections |
| `05-historial--list--phone.png` | Historial collapsed list (includes an Abandonado count) |
| `05-historial--list--laptop.png` | Historial collapsed list (includes an Abandonado count) |
| `05-historial--detail-abandonado--phone.png` | Historial: Abandonado badge and detail |
| `05-historial--detail-abandonado--laptop.png` | Historial: Abandonado badge and detail |
| `05-historial--detail-corrections--phone.png` | Historial expanded detail with Correcciones |
| `05-historial--detail-corrections--laptop.png` | Historial expanded detail with Correcciones |
| `05-historial--correcciones-no-enviadas--phone.png` | Historial: Correcciones no enviadas (shop view, no apply button) |
| `05-historial--correcciones-no-enviadas--laptop.png` | Historial: Correcciones no enviadas (shop view, no apply button) |
| `05-historial--correcciones-no-enviadas-admin--phone.png` | Historial: Correcciones no enviadas with Aplicar corrección (admin) |
| `05-historial--correcciones-no-enviadas-admin--laptop.png` | Historial: Correcciones no enviadas with Aplicar corrección (admin) |
| `05-historial--empty--phone.png` | Historial empty state |
| `05-historial--empty--laptop.png` | Historial empty state |
| `06-modo-encargado--wrong-password--phone.png` | Modo encargado wrong-password error |
| `06-modo-encargado--wrong-password--laptop.png` | Modo encargado wrong-password error |
| `07-ajustes-productos--list-activos--phone.png` | Productos Activos list |
| `07-ajustes-productos--list-activos--laptop.png` | Productos Activos list |
| `07-ajustes-productos--list-inactivos--phone.png` | Productos Inactivos |
| `07-ajustes-productos--list-inactivos--laptop.png` | Productos Inactivos |
| `07-ajustes-productos--search-empty--phone.png` | Productos search with no results |
| `07-ajustes-productos--search-empty--laptop.png` | Productos search with no results |
| `07-ajustes-productos--editing-form--phone.png` | Product edit full-screen / sticky panel (no list bleed-through on phone) |
| `07-ajustes-productos--editing-form--laptop.png` | Product edit full-screen / sticky panel (no list bleed-through on phone) |
| `07-ajustes-productos--new-with-photo--phone.png` | New product form with photo preview |
| `07-ajustes-productos--new-with-photo--laptop.png` | New product form with photo preview |
| `07-ajustes-productos--unit-change-warning--phone.png` | Unit-change warning on product with movements |
| `07-ajustes-productos--unit-change-warning--laptop.png` | Unit-change warning on product with movements |
| `07-ajustes-productos--dias-obligatorios-form--phone.png` | Obligatorio los días: chips L M X J V S D, Todos / Ninguno, helper text |
| `07-ajustes-productos--dias-obligatorios-form--laptop.png` | Obligatorio los días: chips L M X J V S D, Todos / Ninguno, helper text |
| `07-ajustes-productos--lista-movil--phone.png` | Phone list default: name, then unit, minimum and compulsory days (two lines) |
| `07-ajustes-productos--lista-movil--laptop.png` | Phone list default: name, then unit, minimum and compulsory days (two lines) |
| `07-ajustes-productos--modo-ordenar--phone.png` | Phone list in Ordenar: drag handle and arrows visible |
| `07-ajustes-productos--modo-ordenar--laptop.png` | Phone list in Ordenar: drag handle and arrows visible |
| `07-ajustes-productos--seleccion-varios--phone.png` | Several products selected: Días obligatorios… / Quitar selección |
| `07-ajustes-productos--seleccion-varios--laptop.png` | Several products selected: Días obligatorios… / Quitar selección |
| `07-ajustes-productos--dias-obligatorios-masivo--phone.png` | Bulk Días obligatorios dialog (lunes y jueves for 3 products) |
| `07-ajustes-productos--dias-obligatorios-masivo--laptop.png` | Bulk Días obligatorios dialog (lunes y jueves for 3 products) |
| `07-ajustes-productos--dias-obligatorios-deshacer--phone.png` | Toast with Deshacer (10 s); rows now say Obligatorio lunes y jueves |
| `07-ajustes-productos--dias-obligatorios-deshacer--laptop.png` | Toast with Deshacer (10 s); rows now say Obligatorio lunes y jueves |
| `07-ajustes-productos--drag-in-progress--phone.png` | Drag reorder in progress |
| `07-ajustes-productos--drag-in-progress--laptop.png` | Drag reorder in progress |
| `20-panel--aviso-conteo-sin-enviar--phone.png` | Panel: "Conteo sin enviar" warning (open for more than 2 hours) |
| `20-panel--aviso-conteo-sin-enviar--laptop.png` | Panel: "Conteo sin enviar" warning (open for more than 2 hours) |
| `20-panel--proximos-pedidos--phone.png` | Próximos pedidos: suppliers with Días de reparto (6 rows, then Ver más) and one line for the rest |
| `20-panel--proximos-pedidos--laptop.png` | Próximos pedidos: suppliers with Días de reparto (6 rows, then Ver más) and one line for the rest |
| `20-panel--completo--phone.png` | Panel: summary, three figures, Estado de los productos, Pedidos por proveedor, Recepción, Tendencias de uso, Registro |
| `20-panel--completo--laptop.png` | Panel: summary, three figures, Estado de los productos, Pedidos por proveedor, Recepción, Tendencias de uso, Registro |
| `20-panel--filtro-en-rotura--phone.png` | Panel: the En rotura card pressed filters Estado de los productos |
| `20-panel--filtro-en-rotura--laptop.png` | Panel: the En rotura card pressed filters Estado de los productos |
| `20-panel--pedidos-tras-hecho--phone.png` | Pedidos por proveedor after Hecho: the supplier collapses to its Hecho line with Deshacer |
| `20-panel--pedidos-tras-hecho--laptop.png` | Pedidos por proveedor after Hecho: the supplier collapses to its Hecho line with Deshacer |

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

