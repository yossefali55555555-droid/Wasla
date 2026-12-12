import { createContext, useContext, useEffect, useMemo } from 'react';

// The site is light only (the owner's choice, Dec 2026). The context stays so
// existing callers keep working; toggleTheme does nothing.
const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    try {
      localStorage.removeItem('wasla-theme');
    } catch {
      /* ignore */
    }
  }, []);
  const value = useMemo(() => ({ theme: 'light', toggleTheme: () => {} }), []);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
