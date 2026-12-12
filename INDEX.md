# Design review screenshots — 2026-12-12

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: laptop.
Filtered to screens starting with: 07-, 10-.

| File | State |
| --- | --- |
| `07-ajustes-productos--list-activos--laptop.png` | Productos: from 1024px the edit panel is always open, on the first product; phones show the list |
| `07-ajustes-productos--list-inactivos--laptop.png` | Productos Inactivos |
| `07-ajustes-productos--search-empty--laptop.png` | Productos search with no results |
| `07-ajustes-productos--editing-form--laptop.png` | Product edit full-screen / sticky panel (no list bleed-through on phone) |
| `07-ajustes-productos--new-with-photo--laptop.png` | New product form with photo preview |
| `07-ajustes-productos--unit-change-warning--laptop.png` | Unit-change warning on product with movements |
| `07-ajustes-productos--dias-obligatorios-form--laptop.png` | Obligatorio los días: chips L M X J V S D, Todos / Ninguno, helper text |
| `07-ajustes-productos--lista-movil--laptop.png` | Phone list default: name, then unit, minimum and compulsory days (two lines) |
| `07-ajustes-productos--modo-ordenar--laptop.png` | Phone list in Ordenar: drag handle and arrows visible |
| `07-ajustes-productos--seleccion-varios--laptop.png` | Several products selected: Días obligatorios… / Quitar selección |
| `07-ajustes-productos--dias-obligatorios-masivo--laptop.png` | Bulk Días obligatorios dialog (lunes y jueves for 3 products) |
| `07-ajustes-productos--dias-obligatorios-deshacer--laptop.png` | Toast with Deshacer (10 s); rows now say Obligatorio lunes y jueves |
| `07-ajustes-productos--drag-in-progress--laptop.png` | Drag reorder in progress |
| `10-ajustes-proveedores--list--laptop.png` | Proveedores: from 1024px the edit panel is always open, on the first supplier; phones show the list |
| `10-ajustes-proveedores--detail-edit--laptop.png` | Proveedor detail/edit with contact fields |
| `10-ajustes-proveedores--absorber-dialog--laptop.png` | Absorber duplicado confirmation Dialog |
| `10-ajustes-proveedores--pedidos-campos--laptop.png` | Proveedor: Días de reparto, Antelación, Hora límite, Cómo se pide, Pedido mínimo (€), Otras condiciones (all optional) |
| `10-ajustes-proveedores--metodo-portal--laptop.png` | Cómo se pide "portal": the contact field with its own label and input type |
| `10-ajustes-proveedores--metodo-email--laptop.png` | Cómo se pide "email": the contact field with its own label and input type |
| `10-ajustes-proveedores--metodo-whatsapp--laptop.png` | Cómo se pide "whatsapp": the contact field with its own label and input type |
| `10-ajustes-proveedores--metodo-telefono--laptop.png` | Cómo se pide "telefono": the contact field with its own label and input type |
| `10-ajustes-proveedores--metodo-ninguno--laptop.png` | Cómo se pide "Sin indicar": no contact field |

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
- Control de stock and Tendencias: 35 daily counts for 3 products, delivery days for every supplier but two, one Hecho received and one with nothing risen, an open count from 2 h 10 min ago, and a long-named supplier with long Otras condiciones
- Sample Excel: 13-ajustes-exportar--muestra-31-dias.xlsx ("Solana conteos 12 nov a 12 dic 2026.xlsx")
- Sample Excel: 13-ajustes-exportar--muestra-60-dias.xlsx ("Solana conteos 14 oct a 12 dic 2026.xlsx")

## Gaps / not captured

- 17-proveedores dialogo-asignar / toast-deshacer: no product without supplier

## Zip

`/home/runner/work/in-store-app/in-store-app/solana-stock-pro/screenshots-review-2026-12-12.zip`

