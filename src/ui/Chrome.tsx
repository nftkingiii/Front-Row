import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

let modeCache: Promise<'live' | 'mock'> | null = null;
export function useMode() {
  const [mode, setMode] = useState<'live' | 'mock' | null>(null);
  useEffect(() => {
    modeCache ||= api.health().then((h) => h.mode).catch(() => 'mock' as const);
    modeCache.then(setMode);
  }, []);
  return mode;
}

export function Chrome({ children, nav }: { children: ReactNode; nav?: ReactNode }) {
  const mode = useMode();
  return (
    <>
      <header className="top">
        <Link to="/" className="brand">Front Row</Link>
        <nav>
          {nav}
          {mode === 'mock' && <span className="demo-flag" title="No Clothsy key is set, so try-ons show a labelled demo image">Demo<span className="wide"> mode</span></span>}
        </nav>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Front Row` : 'Front Row';
  }, [title]);
}
