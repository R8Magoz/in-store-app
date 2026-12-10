# Design review screenshots — 2026-12-10

Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.
Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.
Viewports filtered to: phone, laptop.
Filtered to screens starting with: 08-, 18-.

| File | State |
| --- | --- |
| `08-ajustes-unidades--list--phone.png` | Ajustes Unidades y familias: "Paso de + y −" (1 or 0,5) per unit |
| `08-ajustes-unidades--list--laptop.png` | Ajustes Unidades y familias: "Paso de + y −" (1 or 0,5) per unit |
| `18-paso-conteo--kg-tres-pulsaciones--phone.png` | Conteo card, kg product: + pressed three times from empty gives "1,5" (step 0,5 from the unit) |
| `18-paso-conteo--kg-tres-pulsaciones--laptop.png` | Conteo card, kg product: + pressed three times from empty gives "1,5" (step 0,5 from the unit) |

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

