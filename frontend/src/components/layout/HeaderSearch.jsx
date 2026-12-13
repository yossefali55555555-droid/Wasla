import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const HIDDEN_ON = /^\/(login|register|forgot-password|reset-password|pending|rejected|suspended)/;
import Icon from '../common/Icon.jsx';

/** Search box in the header: goes to the products page with the words typed. */
export default function HeaderSearch() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [q, setQ] = useState('');
  if (HIDDEN_ON.test(pathname)) return null;
  const submit = (e) => {
    e.preventDefault();
    const term = q.trim();
    navigate(term ? `/products?q=${encodeURIComponent(term)}` : '/products');
  };
  return (
    <form className="header-search" role="search" onSubmit={submit}>
      <input
        className="header-search__input"
        type="search"
        placeholder="دوّر على منتج: حديد، أسمنت، سيراميك…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="دوّر على منتج"
      />
      <button type="submit" className="header-search__btn" aria-label="دوّر">
        <Icon name="search" size={18} />
      </button>
    </form>
  );
}
