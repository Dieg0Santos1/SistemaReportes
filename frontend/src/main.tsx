import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { OrdenCompraPage } from './pages/OrdenCompraPage';
import { PrintLetrasPage } from './pages/PrintLetrasPage';
import { OrdenVentaPage } from './pages/OrdenVentaPage';
import './styles.css';

type PageKey = 'letras' | 'orden-compra' | 'orden-venta';

function getCurrentPage(): PageKey {
  return window.location.hash === '#/orden-compra' ? 'orden-compra' : window.location.hash === '#/orden-venta' ? 'orden-venta' : 'letras';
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
      {page === 'orden-compra' ? <OrdenCompraPage /> : page === 'orden-venta' ? <OrdenVentaPage /> : <PrintLetrasPage />}
    </App>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Shell />
  </StrictMode>
);
