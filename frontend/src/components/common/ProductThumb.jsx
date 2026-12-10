import Icon from './Icon.jsx';
import { catalogImageUrl } from '../../services/api.js';

/** Product photo from the catalog, or a quiet placeholder when there is none. */
export default function ProductThumb({ imageId, name = '', size = 64, className = '' }) {
  const style = { width: size, height: size };
  if (!imageId) {
    return (
      <span className={`product-thumb product-thumb--empty ${className}`} style={style} aria-hidden="true">
        <Icon name="box" size={Math.round(size * 0.42)} />
      </span>
    );
  }
  return <img className={`product-thumb ${className}`} style={style} src={catalogImageUrl(imageId)} alt={name} width={size} height={size} loading="lazy" decoding="async" />;
}
