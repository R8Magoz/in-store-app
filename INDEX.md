# Design review screenshots — 2026-12-10

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 17-.

| File | State |
| --- | --- |
| `17-proveedores--filtro-sin-proveedor--phone.png` | Productos filtered to "Sin proveedor (N)": full names; Sin foto and Sin proveedor cues after the second line |
| `17-proveedores--filtro-sin-proveedor--laptop.png` | Productos filtered to "Sin proveedor (N)": full names; Sin foto and Sin proveedor cues after the second line |
| `17-proveedores--dialogo-asignar--phone.png` | Asignar proveedor dialog: search, active suppliers, "Asignar a N productos" |
| `17-proveedores--dialogo-asignar--laptop.png` | Asignar proveedor dialog: search, active suppliers, "Asignar a N productos" |
| `17-proveedores--toast-deshacer--phone.png` | Toast "Proveedor asignado a N productos" with Deshacer (10 s) |
| `17-proveedores--toast-deshacer--laptop.png` | Toast "Proveedor asignado a N productos" with Deshacer (10 s) |
| `17-proveedores--formulario-producto--phone.png` | Product form: "Proveedor" field with the active suppliers and "Sin proveedor" |
| `17-proveedores--formulario-producto--laptop.png` | Product form: "Proveedor" field with the active suppliers and "Sin proveedor" |
| `17-proveedores--conteo-con-proveedor--phone.png` | Conteo (admin): supplier as the last, faint item of the info line; no Sin foto cue for any role |
| `17-proveedores--conteo-con-proveedor--laptop.png` | Conteo (admin): supplier as the last, faint item of the info line; no Sin foto cue for any role |
| `17-proveedores--conteo-tienda--phone.png` | Conteo as Tienda: no Sin foto or Sin proveedor cues |
| `17-proveedores--conteo-tienda--laptop.png` | Conteo as Tienda: no Sin foto or Sin proveedor cues |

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

