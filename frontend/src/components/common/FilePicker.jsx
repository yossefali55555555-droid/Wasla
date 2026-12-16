import { useState } from 'react';
import Icon from './Icon.jsx';

/**
 * A file input that looks like the rest of the app (the browser's own one shows
 * "Choose File / No file chosen" in English). The real input stays in the page
 * for keyboards, screen readers and tests.
 */
export default function FilePicker({ id, accept, capture, onChange, disabled, testId, label = 'اختار صورة', icon = 'camera' }) {
  const [name, setName] = useState('');
  return (
    <div className={`file-pick${disabled ? ' is-disabled' : ''}`}>
      <input
        id={id}
        type="file"
        accept={accept}
        capture={capture}
        className="sr-only file-pick__input"
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => {
          setName(e.target.files?.[0]?.name || '');
          onChange?.(e);
        }}
      />
      <label htmlFor={id} className="btn btn-outline file-pick__btn">
        <Icon name={icon} size={18} /> {name ? 'غيّر الصورة' : label}
      </label>
      <span className="file-pick__name" title={name}>{name || 'لسه مفيش صورة'}</span>
    </div>
  );
}
