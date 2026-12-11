import { STOCK_LEVEL_LABEL, STOCK_LEVEL_TEXT_CLASS, VALOR_INUSUAL_CLASS, isValorInusual, stockLevel, type StockLevel } from '../../lib/stockLevel';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CountCorrection, CountLine, CountSession, DiscardedCorrection } from '../../api/client';
import { TURNO_LABEL } from '../../lib/turnos';
import { exportsApi, stockApi, userFacingApiError } from '../../api/client';
import { saveBlob } from '../../lib/exportar';
import { canAccessAdmin } from '../../auth/access';
import { useAuth } from '../../auth/AuthContext';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { fechaOperativaConHora, madridDayKey } from '../../lib/fechaOperativa';
import { correctionText } from './conteoScope';

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function sameLocalDay(iso?: string | null) {
  if (!iso) return false;
  return madridDayKey(iso) === madridDayKey();
}

function signedDiff(diff: number, unit: string) {
  const sign = diff > 0 ? '+' : diff < 0 ? '−' : '';
  const abs = Math.abs(diff);
  return `${sign}${fmtNum(abs)}${unit ? `\u00A0${unit}` : ''}`;
}

function qtyText(n: number, unit = '') {
  // Keep number+unit together for tabular spacing (call sites wrap with tabular-nums).
  return `${fmtNum(n)}${unit ? `\u00A0${unit}` : ''}`;
}

/** Quantity in mono/tabular; optional body-font label (visible on phone, sr-only on desktop). */
function QtyCell({
  label,
  children,
  emphasize,
}: {
  label?: string;
  children: ReactNode;
  emphasize?: boolean;
}) {
  return (
    <span className="text-base text-text">
      {label ? <span className="text-sm text-text-muted font-sans min-[1024px]:sr-only">{label}: </span> : null}
      <span className={`tabular-nums whitespace-nowrap ${emphasize ? 'font-semibold' : ''}`.trim()}>
        {children}
      </span>
    </span>
  );
}

type Detail = { lines: CountLine[]; corrections: CountCorrection[]; discarded: DiscardedCorrection[] };

/**
 * One status section of a count: En rotura (with Faltan), Casi en el mínimo, or Por encima del
 * máximo (with Sobran). Words and colours from lib/stockLevel.ts.
 */
function StatusSection({ level, lines }: { level: Exclude<StockLevel, 'ok'>; lines: CountLine[] }) {
  const isMax = level === 'encima_maximo';
  const limitLabel = isMax ? 'Máximo' : 'Mínimo';
  const gapLabel = level === 'en_rotura' ? 'Faltan' : isMax ? 'Sobran' : null;
  const cols = gapLabel ? 'min-[1024px]:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]' : 'min-[1024px]:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,1fr))]';
  return (
    <section className="space-y-2" aria-label={STOCK_LEVEL_LABEL[level]}>
      <h2 className={`text-base font-bold ${STOCK_LEVEL_TEXT_CLASS[level]}`}>{STOCK_LEVEL_LABEL[level]}</h2>
      {lines.length === 0 ? (
        <p className="text-base text-text-muted">Ninguno.</p>
      ) : (
        <ul className="space-y-2">
          <li className={`hidden min-[1024px]:grid ${cols} min-[1024px]:gap-3 text-sm text-text-muted`}>
            <span>Producto</span>
            <span>Registrado</span>
            <span>{limitLabel}</span>
            {gapLabel ? <span>{gapLabel}</span> : null}
          </li>
          {lines.map((line) => {
            const unit = line.unitAbrev || '';
            const counted = Number(line.countedQty);
            const limit = isMax ? Number(line.maxStock ?? 0) : Number(line.minStock ?? 0);
            const gap = level === 'en_rotura' ? Math.max(0, limit - counted) : isMax ? Math.max(0, counted - limit) : 0;
            return (
              <li
                key={line.productId}
                className={`grid grid-cols-1 gap-1 ${cols} min-[1024px]:gap-3 min-[1024px]:items-baseline`}
              >
                <p className="text-base text-text min-[1024px]:contents">
                  <span className="font-bold">{line.productName}</span>
                  <span className="min-[1024px]:hidden flex flex-wrap gap-x-4 text-text-muted tabular-nums">
                    <span>{`Registrado ${qtyText(counted, unit)}`}</span>
                    <span>{`${limitLabel} ${qtyText(limit, unit)}`}</span>
                    {gapLabel && gap > 0 ? <span>{`${gapLabel} ${qtyText(gap, unit)}`}</span> : null}
                  </span>
                </p>
                <span className="hidden min-[1024px]:contents">
                  <QtyCell label="Registrado" emphasize>
                    {qtyText(counted, unit)}
                  </QtyCell>
                  <QtyCell label={limitLabel} emphasize>
                    {qtyText(limit, unit)}
                  </QtyCell>
                  {gapLabel ? (
                    <QtyCell label={gapLabel} emphasize>
                      {qtyText(gap, unit)}
                    </QtyCell>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function CountHistoryPage() {
  const { user } = useAuth();
  const isAdmin = canAccessAdmin(user);
  const [excelBusy, setExcelBusy] = useState<string | null>(null);
  const [excelErr, setExcelErr] = useState<{ id: string; text: string } | null>(null);

  /** Admins: the Excel file of Ajustes, Exportar a Excel, for this count's day. */
  async function downloadExcel(session: CountSession) {
    const day = madridDayKey(session.startedAt);
    setExcelBusy(session.id);
    setExcelErr(null);
    try {
      const { blob, filename } = await exportsApi.countsXlsx({ desde: day, hasta: day });
      saveBlob(blob, filename);
    } catch (e) {
      setExcelErr({ id: session.id, text: userFacingApiError(e, 'No se pudo descargar el Excel') });
    } finally {
      setExcelBusy(null);
    }
  }
  const nav = useNavigate();
  const [sessions, setSessions] = useState<CountSession[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, Detail>>({});
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [unchangedOpen, setUnchangedOpen] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setErr('');
    try {
      const { sessions: rows } = await stockApi.listSessions('cerrado,abandonado');
      setSessions(rows);
    } catch (e) {
      setSessions([]);
      setErr(userFacingApiError(e, 'No se pudo cargar el historial'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function open(session: CountSession) {
    if (openId === session.id) {
      setOpenId(null);
      return;
    }
    setOpenId(session.id);
    if (details[session.id]) return;
    try {
      const detail = await stockApi.getSession(session.id);
      setDetails((prev) => ({
        ...prev,
        [session.id]: {
          lines: detail.lines,
          corrections: detail.corrections || [],
          discarded: detail.discardedCorrections || [],
        },
      }));
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo cargar el conteo'));
    }
  }

  /** Admin: apply one "Correcciones no enviadas" item, then refresh that card and the list. */
  async function aplicarCorreccion(session: CountSession, correctionId: string) {
    setBusyId(correctionId);
    setErr('');
    try {
      await stockApi.applyDiscardedCorrection(session.id, correctionId);
      const detail = await stockApi.getSession(session.id);
      setDetails((prev) => ({
        ...prev,
        [session.id]: {
          lines: detail.lines,
          corrections: detail.corrections || [],
          discarded: detail.discardedCorrections || [],
        },
      }));
      await load();
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo aplicar la corrección'));
    } finally {
      setBusyId(null);
    }
  }

  async function corregir(session: CountSession) {
    setBusyId(session.id);
    setErr('');
    try {
      await stockApi.reopenSession(session.id);
      nav('/');
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo reabrir el conteo'));
    } finally {
      setBusyId(null);
    }
  }

  if (!sessions) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Cargando historial">
        <div className="h-10 w-40 rounded-lg bg-sal animate-pulse" />
        <div className="h-20 rounded-xl bg-sal animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl text-text">Historial</h1>
        <p className="text-base text-text-muted mt-1">Conteos terminados. Pulsa uno para ver el detalle.</p>
      </div>
      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}
      {sessions.length === 0 && !err ? (
        <div className="card space-y-3">
          <p className="text-base text-text-muted">
            Todavía no hay conteos enviados. Cuando se envíe el primero aparecerá aquí.
          </p>
          <Button onClick={() => nav('/')}>Ir al conteo</Button>
        </div>
      ) : null}
      <ul className="space-y-2">
        {sessions.map((session) => {
          const openRow = openId === session.id;
          const detail = details[session.id];
          const below = session.belowMinCount ?? 0;
          const corrected = (session.revision ?? 0) > 1 || (session.correctionCount ?? 0) > 0;
          const abandoned = session.status === 'abandonado';
          const canCorregir = !abandoned && (isAdmin || sameLocalDay(session.closedAt || session.submittedAt));
          // An abandoned count belongs to the day it was started, not the day it was dropped.
          const whenIso = abandoned
            ? session.startedAt
            : session.submittedAt || session.closedAt || session.startedAt;

          const levelOf = (l: CountLine) =>
            stockLevel(Number(l.countedQty), Number(l.minStock ?? 0), l.maxStock ?? null);
          const belowLines = detail?.lines.filter((l) => levelOf(l) === 'en_rotura') || [];
          const casiLines = detail?.lines.filter((l) => levelOf(l) === 'casi_minimo') || [];
          const encimaLines = detail?.lines.filter((l) => levelOf(l) === 'encima_maximo') || [];
          const changedLines = detail?.lines.filter((l) => Number(l.diff ?? 0) !== 0) || [];
          const unchangedLines = detail?.lines.filter((l) => Number(l.diff ?? 0) === 0) || [];

          return (
            <li key={session.id} className="card !p-0 overflow-hidden" data-session-id={session.id}>
              <button
                type="button"
                className="w-full min-h-12 px-4 py-3 text-left"
                aria-expanded={openRow}
                onClick={() => void open(session)}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-semibold text-text">
                    {fechaOperativaConHora(whenIso)}
                    {/* Two counts a day: the turn after the date ("…, Mediodía"). */}
                    {session.turno ? <span data-testid="historial-turno">, {TURNO_LABEL[session.turno]}</span> : null}
                  </p>
                  {corrected ? <Badge tone="pending">Corregido</Badge> : null}
                  {abandoned ? <Badge tone="neutral">Abandonado</Badge> : null}
                </div>
                <p className="text-sm text-text-muted mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                  <span>{session.countedByName || 'Sin nombre'}</span>
                  <span>
                    {(session.lineCount ?? 0) === 1
                      ? '1 producto'
                      : `${session.lineCount ?? 0} productos`}
                  </span>
                  <span>{below === 1 ? '1 en rotura' : `${below} en rotura`}</span>
                  {(session.optionalCount ?? 0) > 0 ? (
                    <span>{session.optionalCount === 1 ? '1 opcional' : `${session.optionalCount} opcionales`}</span>
                  ) : null}
                </p>
              </button>

              {openRow && detail ? (
                <div className="border-t border-border-light px-4 py-3 space-y-6">
                  {abandoned ? (
                    <section className="space-y-2" aria-label="Conteo abandonado">
                      <p className="text-base text-text">
                        No se envió: no cambió el stock y no se mandó ningún aviso.
                      </p>
                      {detail.lines.filter((l) => l.reviewed).length === 0 ? (
                        <p className="text-base text-text-muted">No se contó ningún producto.</p>
                      ) : (
                        <ul className="space-y-1">
                          {detail.lines
                            .filter((l) => l.reviewed)
                            .map((line) => (
                              <li key={line.productId} className="text-base text-text-muted">
                                {line.productName}:{' '}
                                <span className="tabular-nums whitespace-nowrap">
                                  {qtyText(line.countedQty, line.unitAbrev || '')}
                                </span>
                              </li>
                            ))}
                        </ul>
                      )}
                    </section>
                  ) : (
                  <>
                  {isAdmin ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        variant="secondary"
                        loading={excelBusy === session.id}
                        onClick={() => void downloadExcel(session)}
                        data-testid="historial-excel"
                      >
                        Descargar Excel
                      </Button>
                      {excelErr?.id === session.id ? (
                        <p className="text-sm text-rejected-text" role="alert">
                          {excelErr.text}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  {/* 1. Statuses: En rotura always; Casi en el mínimo and Por encima del máximo when they have products. */}
                  <StatusSection level="en_rotura" lines={belowLines} />
                  {casiLines.length > 0 ? <StatusSection level="casi_minimo" lines={casiLines} /> : null}
                  {encimaLines.length > 0 ? <StatusSection level="encima_maximo" lines={encimaLines} /> : null}

                  {/* 2. Correcciones */}
                  <section className="space-y-2" aria-label="Correcciones">
                    <h2 className="text-base font-bold text-text">Correcciones</h2>
                    {(detail.corrections || []).length === 0 ? (
                      <p className="text-base text-text-muted">Ninguna.</p>
                    ) : (
                      <ul className="space-y-2">
                        <li className="hidden min-[1024px]:grid min-[1024px]:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] min-[1024px]:gap-3 text-sm text-text-muted">
                          <span>Producto</span>
                          <span>Antes</span>
                          <span>Después</span>
                          <span>Quién</span>
                          <span>Cuándo</span>
                        </li>
                        {detail.corrections.map((c) => {
                          const unit = c.unitAbrev || '';
                          const when = c.createdAt
                            ? new Date(c.createdAt).toLocaleTimeString('es-ES', {
                                timeZone: 'Europe/Madrid',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Sin hora';
                          return (
                            <li
                              key={c.id}
                              className="grid grid-cols-1 gap-1 min-[1024px]:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] min-[1024px]:gap-3 min-[1024px]:items-baseline"
                            >
                              <p className="text-base text-text min-[1024px]:contents">
                                <span className="font-semibold">{c.productName}</span>
                                <span className="min-[1024px]:hidden text-text-muted">
                                  {', '}
                                  <span className="whitespace-nowrap">{`de ${fmtNum(c.oldQty)} a ${qtyText(c.newQty, unit)}`}</span>
                                </span>
                                <span className="min-[1024px]:hidden flex flex-wrap gap-x-4 text-sm text-text-muted">
                                  <span>{c.employeeName || 'Sin nombre'}</span>
                                  <span>{when}</span>
                                </span>
                              </p>
                              <span className="hidden min-[1024px]:contents">
                                <QtyCell label="Antes">{qtyText(c.oldQty, unit)}</QtyCell>
                                <QtyCell label="Después">{qtyText(c.newQty, unit)}</QtyCell>
                                <span className="text-base text-text">{c.employeeName || 'Sin nombre'}</span>
                                <span className="text-base text-text tabular-nums">{when}</span>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>

                  {(detail.discarded || []).length > 0 ? (
                    <section className="space-y-2" aria-label="Correcciones no enviadas">
                      <h2 className="text-base font-bold text-text">Correcciones no enviadas</h2>
                      <p className="text-sm text-text-muted">
                        Se descartaron al empezar un conteo nuevo. No cambiaron el stock.
                      </p>
                      <ul className="space-y-2">
                        {detail.discarded.map((dc) => (
                          <li
                            key={dc.id}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="text-base text-text tabular-nums">
                              {correctionText(dc.productName, dc.sentQty, dc.discardedQty, dc.unitAbrev)}
                            </span>
                            {dc.appliedAt ? (
                              <Badge tone="approved">Aplicada</Badge>
                            ) : isAdmin ? (
                              <Button
                                variant="secondary"
                                loading={busyId === dc.id}
                                disabled={busyId !== null}
                                onClick={() => void aplicarCorreccion(session, dc.id)}
                              >
                                Aplicar corrección
                              </Button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null}

                  {/* 3. Cambios desde el conteo anterior */}
                  <section className="space-y-2" aria-label="Cambios desde el conteo anterior">
                    <h2 className="text-base font-bold text-text">Cambios desde el conteo anterior</h2>
                    {changedLines.length === 0 ? (
                      <p className="text-base text-text-muted">Ninguno.</p>
                    ) : (
                      <ul className="space-y-2">
                        <li className="hidden min-[1024px]:grid min-[1024px]:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] min-[1024px]:gap-3 text-sm text-text-muted">
                          <span>Producto</span>
                          <span>Anterior</span>
                          <span>Actual</span>
                          <span>Diferencia</span>
                        </li>
                        {changedLines.map((line) => {
                          const prev = Number(line.expectedQty ?? 0);
                          const cur = Number(line.countedQty);
                          const diff = Number(line.diff ?? cur - prev);
                          const unit = line.unitAbrev || '';
                          return (
                            <li
                              key={line.productId}
                              className="grid grid-cols-1 gap-1 min-[1024px]:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] min-[1024px]:gap-3 min-[1024px]:items-baseline"
                            >
                              <p className="text-base text-text min-[1024px]:contents">
                                <span className="font-bold">
                                  {line.productName}
                                  {isValorInusual(cur, prev) ? (
                                    <span className={`ml-2 text-sm font-semibold ${VALOR_INUSUAL_CLASS}`}>Valor inusual</span>
                                  ) : null}
                                </span>
                                {/* One change per line: "Harina de fuerza, de 4 a 8 kg", then the difference. */}
                                <span className="min-[1024px]:hidden text-text-muted tabular-nums">
                                  {', '}
                                  <span className="whitespace-nowrap" data-testid="cambio-valor">{`de ${fmtNum(prev)} a ${qtyText(cur, unit)}`}</span>
                                  <span className="ml-3 whitespace-nowrap" data-testid="cambio-diferencia">{signedDiff(diff, unit)}</span>
                                </span>
                              </p>
                              <span className="hidden min-[1024px]:contents">
                                <QtyCell label="Anterior">{qtyText(prev, unit)}</QtyCell>
                                <QtyCell label="Actual">{qtyText(cur, unit)}</QtyCell>
                                <QtyCell label="Diferencia" emphasize>
                                  {signedDiff(diff, unit)}
                                </QtyCell>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>

                  {/* 4. Sin cambios */}
                  <section className="space-y-2" aria-label="Sin cambios">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-base font-bold text-text min-h-[var(--target-min)]"
                      aria-expanded={unchangedOpen[session.id] === true}
                      onClick={() =>
                        setUnchangedOpen((prev) => ({ ...prev, [session.id]: !prev[session.id] }))
                      }
                    >
                      Sin cambios (
                      {unchangedLines.length === 1
                        ? '1 producto'
                        : `${unchangedLines.length} productos`}
                      )
                      {unchangedOpen[session.id] ? (
                        <ChevronDown size={20} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                    {unchangedOpen[session.id] ? (
                      <ul className="space-y-1">
                        {unchangedLines.map((line) => (
                          <li key={line.productId} className="text-base text-text-muted">
                            {line.productName}:{' '}
                            <span className="tabular-nums whitespace-nowrap">
                              {qtyText(line.countedQty, line.unitAbrev || '')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </section>

                  </>
                  )}
                  {canCorregir ? (
                    <Button
                      variant="secondary"
                      loading={busyId === session.id}
                      disabled={busyId === session.id}
                      onClick={() => void corregir(session)}
                    >
                      Corregir
                    </Button>
                  ) : null}
                </div>
              ) : openRow ? (
                <div className="border-t border-border-light px-4 py-3 text-base text-text-muted">Cargando detalle…</div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
