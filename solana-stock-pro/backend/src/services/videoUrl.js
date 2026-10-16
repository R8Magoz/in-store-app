/**
 * Parse a public video URL into { provider, externalId, startSeconds }.
 * Hosts must be allowlisted by the caller.
 */

export function extractHostname(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

export function parseVideoUrl(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl || '').trim());
  } catch {
    return { error: 'URL de vídeo no válida' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { error: 'URL de vídeo no válida' };
  }

  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/+$/, '');
  let startSeconds = 0;
  const t = url.searchParams.get('t') || url.searchParams.get('start');
  if (t) {
    startSeconds = parseTimestamp(t);
  }

  // youtu.be/<id>
  if (host === 'youtu.be') {
    const id = path.split('/').filter(Boolean)[0];
    if (!id) return { error: 'No se pudo identificar el vídeo de YouTube' };
    return { provider: 'youtube', externalId: id, startSeconds, host };
  }

  // youtube.com/watch?v=, /embed/, /shorts/
  if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
    let id = url.searchParams.get('v');
    if (!id && path.startsWith('/embed/')) id = path.slice('/embed/'.length).split('/')[0];
    if (!id && path.startsWith('/shorts/')) id = path.slice('/shorts/'.length).split('/')[0];
    if (!id && path.startsWith('/live/')) id = path.slice('/live/'.length).split('/')[0];
    if (!id) return { error: 'No se pudo identificar el vídeo de YouTube' };
    return { provider: 'youtube', externalId: id, startSeconds, host: host.replace(/^www\./, '') };
  }

  // vimeo.com/<id> or player.vimeo.com/video/<id>
  if (host === 'vimeo.com' || host === 'www.vimeo.com') {
    const parts = path.split('/').filter(Boolean);
    const id = parts.find((p) => /^\d+$/.test(p));
    if (!id) return { error: 'No se pudo identificar el vídeo de Vimeo' };
    return { provider: 'vimeo', externalId: id, startSeconds, host: 'vimeo.com' };
  }
  if (host === 'player.vimeo.com') {
    const m = path.match(/\/video\/(\d+)/);
    if (!m) return { error: 'No se pudo identificar el vídeo de Vimeo' };
    return { provider: 'vimeo', externalId: m[1], startSeconds, host: 'player.vimeo.com' };
  }

  return { error: 'Proveedor de vídeo no admitido' };
}

function parseTimestamp(raw) {
  const s = String(raw);
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!m) return 0;
  return (parseInt(m[1] || '0', 10) * 3600)
    + (parseInt(m[2] || '0', 10) * 60)
    + parseInt(m[3] || '0', 10);
}

export function hostAllowed(hostname, allowedHosts) {
  if (!hostname) return false;
  const normalized = String(hostname).toLowerCase().replace(/^www\./, '');
  const list = (allowedHosts || []).map((h) => String(h).toLowerCase().replace(/^www\./, ''));
  return list.includes(normalized) || list.includes(`www.${normalized}`);
}
