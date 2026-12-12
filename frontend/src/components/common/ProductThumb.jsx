import { catalogImageUrl } from '../../services/api.js';

/**
 * Product photo from the catalog. Without a photo: a quiet tile with the
 * product's first letter (no icons). `fill` makes it a square that fills
 * its container (product grid tiles).
 */
export default function ProductThumb({ imageId, name = '', size = 64, fill = false, className = '' }) {
  const style = fill ? undefined : { width: size, height: size };
  const cls = `product-thumb${fill ? ' product-thumb--fill' : ''} ${className}`;
  if (!imageId) {
    return (
      <span className={`${cls} product-thumb--empty`} style={style} aria-hidden="true">
        <span style={fill ? undefined : { fontSize: Math.round(size * 0.42) }}>{(name.trim()[0] || '؟').toUpperCase()}</span>
      </span>
    );
  }
  return (
    <img
      className={cls}
      style={style}
      src={catalogImageUrl(imageId)}
      alt={name}
      width={fill ? undefined : size}
      height={fill ? undefined : size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}
