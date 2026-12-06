/** Persist pending Conteo Guardar payloads for offline flush. */

const KEY = 'solana.conteo.offlineQueue.v1';

export type ConteoQueueItem = {
  sessionId: string;
  productId: string;
  countedQty: number;
  queuedAt: string;
};

function readRaw(): ConteoQueueItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRaw(items: ConteoQueueItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Quota / private mode — ignore; caller still shows error state.
  }
}

export function listQueued(sessionId?: string): ConteoQueueItem[] {
  const all = readRaw();
  if (!sessionId) return all;
  return all.filter((item) => item.sessionId === sessionId);
}

export function enqueueSave(item: Omit<ConteoQueueItem, 'queuedAt'>) {
  const next = readRaw().filter(
    (row) => !(row.sessionId === item.sessionId && row.productId === item.productId),
  );
  next.push({ ...item, queuedAt: new Date().toISOString() });
  writeRaw(next);
  return next;
}

export function dequeueSave(sessionId: string, productId: string) {
  const next = readRaw().filter(
    (row) => !(row.sessionId === sessionId && row.productId === productId),
  );
  writeRaw(next);
  return next;
}

export function clearSessionQueue(sessionId: string) {
  const next = readRaw().filter((row) => row.sessionId !== sessionId);
  writeRaw(next);
  return next;
}
