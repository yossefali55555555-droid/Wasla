import { useEffect } from 'react';

export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | وصلة` : 'وصلة | Wasla — مواد البناء من المورد للموقع';
  }, [title]);
}
