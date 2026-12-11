# Plan: two counts a day (PR 4, second test round)

Status: approved by Marc and implemented in PR 4, with these decisions on the questions below: usage option A (unit test: a two-count day gives the same daily use as that day with only its night count); the night button is off while the midday count is open, and Corregir is off while the other turn is open; only the night count stops the "no se ha enviado" email, which then says "No se ha enviado el conteo de noche. El de mediodía sí, a las 15:47."; the Excel Turno cell stays empty on one-count days.

## 1. Settings and migration (033)

`app_settings` gets five columns (all with defaults, nothing destructive):

| Column | Type | Default | Screen |
|---|---|---|---|
| `dos_conteos_enabled` | boolean | false | "Dos conteos al día" |
| `conteo_mediodia_desde` | text "HH:MM" | '15:00' | "Conteo de mediodía, a partir de" |
| `conteo_noche_desde` | text "HH:MM" | '20:00' | "Conteo de noche, a partir de" |
| `dos_conteos_dias` | int[] (ISO 1 to 7) | '{}' | "Días con dos conteos" |
| `obligatorios_mediodia` | boolean | false | false = "Solo en el conteo de noche", true = "En los dos conteos" |

`count_sessions` gets `turno text NULL CHECK (turno IN ('mediodia','noche'))`, plus a partial unique index: at most one sent count per Madrid day and turn (`status = 'cerrado' AND submitted_at IS NOT NULL AND turno IS NOT NULL`, keyed on the Madrid day of `started_at` and `turno`). Existing rows stay `NULL` (one count a day).

New page **Admin, Conteos** (`/admin/conteos`, after Email diario), admins only, with the API `GET/PUT /api/settings/conteos`. The times are guidance only ("A partir de las 20:00"); a turn can always be started earlier.

## 2. How a count gets its turn

- The turn is fixed **when the count starts**, from that day's settings. A two-count day is when `dos_conteos_enabled` is on and the Madrid weekday is in `dos_conteos_dias`. Changing the settings later does not change open or sent counts.
- `POST /api/stock/counts/sessions` takes `{ turno }`. On a two-count day `turno` is required ('mediodia' or 'noche'); on other days it must be empty (`NULL`). Starting a turn that is already sent today returns 409 "El conteo de mediodía de hoy ya está enviado." (Corregir is the way back in).
- Submit re-checks "one sent count per turn per day" (409 with the same kind of message), and the unique index is the last guard.
- Only one count is open at a time (as now, `count_sessions_one_open`).
- **Compulsory set per turn:** compulsory on that day, as now, unless the turn is 'mediodia' and `obligatorios_mediodia` is false; then every product is optional. The snapshot on send (`compulsory_product_ids`) follows this. `GET /counts/sessions/open` returns `turno` and `allOptional`, so Conteo and Revisar use the same rule. One pure function, unit-tested in the backend and mirrored in the frontend: `compulsoryForTurn(product, isoDay, turno, settings)`.
- Pure rules, unit-tested: `isTwoCountDay(settings, day)`, `nextTurn(sentTurnsToday, openTurn)`, `compulsoryForTurn(...)`, `canSendTurn(sentToday, turno)`.

## 3. Conteo screen

- **One-count day:** exactly as in PR 2.
- **Two-count day:** one card per turn, in order, and no automatic start (the person picks the turn):
  - **Sent:** "Conteo de mediodía enviado", "Por Jordi, hoy a las 15:47.", "Corregir".
  - **Not started:** "Conteo de noche", "A partir de las 20:00.", "Empezar conteo de noche" (works before the time too).
  - **Open:** the count list as now, with the turn in the title ("Conteo de mediodía").
- When both are sent, only the two sent cards remain, each with Corregir.

## 4. Daily email

- Same schedule and the same rules. A **midday count never emails**: on send it gets no `email_due_at`, so `processDueCountEmails` never picks it up (corrections of it don't either).
- The night count (or the only count) emails as now, and its content uses the latest values, so midday-only changes show up too.

## 5. Historial, Excel and the Admin pages

- **Historial:** each sent count shows its turn after the date ("Jueves 10, Mediodía"); one-count days show no turn.
- **Excel, Conteos sheet:** a new "Turno" column: "Mediodía" or "Noche"; empty on one-count days.
- **Excel, Por producto:** a day's column uses that day's night count, or the only count of the day. Week and month columns use the last count in the period, as now.
- **Control de stock and Tendencias:** statuses use the latest sent count, midday included (the footer says which: "Según el último conteo, jueves 10 a las 15:47, mediodía"). Recepción also sees rises between midday and night.

## 6. Questions before coding

1. **Usage with two counts on one day (needs a decision).** The usage rule measures intervals in **calendar days** between consecutive counts. With a midday count:
   - night (day 1) to midday (day 2) counts as a full day, although it only holds the morning's use, so daily use comes out too low;
   - midday to night on the same day is 0 days, so it is skipped (`mismo_dia`).
   
   A midday count would therefore not "simply add a point"; it would lower the use per day, and with it the suggested order. Two options:
   - **A (recommended):** daily use stays between each day's last count (night, or the only count). Midday counts feed statuses, Recepción and the latest stock for the order, but not use per day.
   - **B:** measure every interval in hours between the counts' send times (hours / 24). This is more precise, but it changes the rule for every day, including one-count days.
2. **Midday count still open when the night starts.** Only one count can be open. Proposal: the night card says "Termina o envía antes el conteo de mediodía." and its button stays off until the midday count is sent. Corregir on a sent turn is likewise off while the other turn is open.
3. **"Hoy no se ha enviado el conteo" email.** Proposal: on a two-count day, only the night count stops it (with only the midday count sent, the email still says the count was not sent).
4. **Excel "Turno" on one-count days:** "Único" (proposed), or leave the column out on those days?

## Tests and screenshots (as in the task)

- Unit: which turn is next, compulsory per turn, one sent count per turn, the two-count day rule; email (midday never queued); Excel (Turno column, Por producto takes the night count).
- E2e: switch two counts on, send the midday count, then see Corregir and "Empezar conteo de noche".
- Screenshots: Admin, Conteos and the Conteo screen with one turn sent, on phone and laptop.
