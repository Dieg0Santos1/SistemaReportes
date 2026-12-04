import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { OrdenCompraPage } from './pages/OrdenCompraPage';
import { PrintLetrasPage } from './pages/PrintLetrasPage';
import './styles.css';

type PageKey = 'letras' | 'orden-compra';

function getCurrentPage(): PageKey {
  return window.location.hash === '#/orden-compra' ? 'orden-compra' : 'letras';
}

function Shell() {
  const [page, setPage] = useState<PageKey>(getCurrentPage);

  useEffect(() => {
    const handleHashChange = () => setPage(getCurrentPage());
    window.addEventListener('hashchange', handleHashChange);

    if (!window.location.hash) {
      window.location.hash = '#/letras';
    }

    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  return (
    <App activePage={page}>
      {page === 'orden-compra' ? <OrdenCompraPage /> : <PrintLetrasPage />}
    </App>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Shell />
  </StrictMode>
);
