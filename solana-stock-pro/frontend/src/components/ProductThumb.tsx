import { useState } from 'react';
import { tokenSwatch } from '../pages/admin/catalogo/colorTokens';

type Props = {
  name: string;
  imgUrl?: string | null;
  colorToken?: string | null;
  sizeClass?: string;
  textClass?: string;
};

/** Product photo with letter-tile fallback; never leaves a broken image. */
export function ProductThumb({
  name,
  imgUrl,
  colorToken,
  sizeClass = 'w-14 h-14',
  textClass = 'text-section',
}: Props) {
  const [failed, setFailed] = useState(false);
  const showImg = Boolean(imgUrl) && !failed;
  const light = colorToken === 'sol' || colorToken === 'harina';

  if (showImg) {
    // The Solana logo used as a placeholder photo is tall: contain it, never crop it.
    const isPlaceholder = /\/logo\.png(\?|$)/.test(imgUrl!);
    return (
      <img
        src={imgUrl!}
        alt=""
        className={`${sizeClass} rounded-lg ${isPlaceholder ? 'object-contain bg-sal' : 'object-cover'}`}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-lg inline-flex items-center justify-center ${textClass} font-bold ${tokenSwatch(colorToken)} ${
        light ? 'text-text' : 'text-sal'
      }`}
    >
      {(name || '?').slice(0, 1).toUpperCase()}
    </span>
  );
}

export default ProductThumb;
