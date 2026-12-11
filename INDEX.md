# Design review screenshots — 2026-12-11

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone.
Filtered to screens starting with: 16-.

| File | State |
| --- | --- |
| `16-cabecera-textos--revisar-antes--phone.png` | Revisar: Antes and Ahora pairs, "Valor inusual" as plain text |
| `16-cabecera-textos--historial-cambios--phone.png` | Historial "Cambios desde el conteo anterior": phone line reads "de X a Y kg", wide layout in columns |
| `16-cabecera-textos--conteo-cabecera--phone.png` | Header: logo 36px (32px on phone) aligned with the title, tabs Conteo | Historial | Admin, no gear |
| `16-cabecera-textos--admin-modo-encargado--phone.png` | Admin in Modo encargado: Admin tab highlighted, "Modo encargado: {nombre}, N min" above the menu, Panel first |
| `16-cabecera-textos--menu-sesion-abierto--phone.png` | Admin menu open (phone): Panel first, last item "Cerrar sesión" |
| `16-cabecera-textos--dialogo-cerrar-sesion--phone.png` | Cerrar sesión dialog opened from the phone menu |
| `16-cabecera-textos--admin-menu--phone.png` | Admin menu for an admin account: name, then Panel, Productos ... Contraseña, Cerrar sesión |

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

