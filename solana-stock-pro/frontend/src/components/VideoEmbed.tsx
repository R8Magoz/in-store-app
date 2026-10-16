import { useState } from 'react';

type Props = {
  provider: 'youtube' | 'vimeo' | string;
  externalId: string;
  startSeconds?: number;
  title?: string;
  className?: string;
};

function embedSrc(provider: string, externalId: string, startSeconds = 0) {
  if (provider === 'youtube') {
    const start = startSeconds > 0 ? `?start=${Math.floor(startSeconds)}` : '';
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(externalId)}${start}`;
  }
  if (provider === 'vimeo') {
    const t = startSeconds > 0 ? `#t=${Math.floor(startSeconds)}s` : '';
    return `https://player.vimeo.com/video/${encodeURIComponent(externalId)}?dnt=1${t}`;
  }
  return null;
}

export function VideoEmbed({ provider, externalId, startSeconds = 0, title = 'Vídeo', className = '' }: Props) {
  const [loaded, setLoaded] = useState(false);
  const src = embedSrc(provider, externalId, startSeconds);
  if (!src) {
    return <p className="text-sm text-solana-muted">Vídeo no disponible</p>;
  }

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-solana-border bg-solana-light aspect-video ${className}`}>
      {!loaded && (
        <button
          type="button"
          onClick={() => setLoaded(true)}
          className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-solana-primary hover:bg-solana-light/80"
        >
          Cargar vídeo
        </button>
      )}
      {loaded && (
        <iframe
          title={title}
          src={src}
          className="absolute inset-0 h-full w-full"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      )}
    </div>
  );
}
