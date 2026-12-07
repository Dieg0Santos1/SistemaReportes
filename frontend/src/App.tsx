import type { ReactNode } from 'react';

type AppProps = {
  activePage?: 'letras' | 'orden-compra' | 'orden-venta';
  children: ReactNode;
};

export default function App({ activePage = 'letras', children }: AppProps) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-title">Sistema Ychiforma</div>
        <nav className="topbar-nav" aria-label="Principal">
          <a className={activePage === 'letras' ? 'active' : undefined} href="#/letras">
            Letras
          </a>
          <a className={activePage === 'orden-compra' ? 'active' : undefined} href="#/orden-compra">
            Orden Compra
          </a>
          <a className={activePage === 'orden-venta' ? 'active' : undefined} href="#/orden-venta">Imprimir OV</a>
          <a aria-disabled="true">Salir</a>
        </nav>
      </header>
      <main className="page">
        {children}
      </main>
    </div>
  );
}
