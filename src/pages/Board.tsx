import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, designerToken } from '../api';
import { Chrome, usePageTitle } from '../ui/Chrome';
import { NotFound } from './NotFound';

type Data = Awaited<ReturnType<typeof api.board>>;
const pad = (n: number) => String(n).padStart(2, '0');
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function Board() {
  const { slug = '' } = useParams();
  const [token] = useState(() => designerToken(slug));
  const [data, setData] = useState<Data | null>(null);
  const [denied, setDenied] = useState(false);
  const [live, setLive] = useState(false);
  usePageTitle(data ? `${data.show.title} board` : 'Board');

  const load = useCallback(() => {
    api.board(slug, token).then(setData).catch((e) => e instanceof ApiError && (e.status === 403 || e.status === 404) && setDenied(true));
  }, [slug, token]);

  useEffect(() => {
    load();
    const es = new EventSource(`/api/shows/${slug}/board/stream?token=${encodeURIComponent(token)}`);
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.onmessage = load;
    for (const k of ['tryon', 'reservation', 'look']) es.addEventListener(k, load);
    return () => es.close();
  }, [slug, token, load]);

  if (denied) return <NotFound what="board" />;
  if (!data) return <Chrome><p className="muted">Loading the board…</p></Chrome>;
  const max = Math.max(1, ...data.looks.map((l) => l.tryons));
  const imgs = new Map(data.show.looks.map((l) => [l.id, l.imageUrl]));
  const ranked = [...data.looks].sort((a, b) => b.reservations - a.reservations || b.tryons - a.tryons);

  return (
    <Chrome nav={<Link to={`/d/${slug}`}>Studio</Link>}>
      <h1 className="display">{data.show.title}</h1>
      <p className="small muted">{live ? 'Live' : 'Reconnecting'}{data.mode === 'mock' ? ' · demo try-ons, no Clothsy credits used' : ''}</p>
      <div className="stats">
        <div className="stat"><b>{data.totals.tryons}</b>try-ons{data.totals.house > 0 && <span className="small muted">{data.totals.house} on our AI models</span>}</div>
        <div className="stat"><b>{data.totals.reservations}</b>reserved</div>
        <div className="stat"><b>{data.totals.avgLatencyMs == null ? 'n/a' : `${(data.totals.avgLatencyMs / 1000).toFixed(1)}s`}</b>{data.mode === 'mock' ? 'average demo wait' : 'average fitting'}</div>
      </div>
      <div className="boardgrid">
        <ol className="demand" aria-label="Demand by look">
          {ranked.map((l) => (
            <li key={l.lookId}>
              {imgs.get(l.lookId) ? <img src={imgs.get(l.lookId)} alt="" /> : <span />}
              <div>
                <b>Look {pad(l.n)}</b> {l.name}
                <div className="small muted">{l.tryons} tried · {l.reservations} reserved{Object.keys(l.sizes).length ? ` · ${Object.entries(l.sizes).map(([s, n]) => `${s} ${n}`).join(', ')}` : ''}</div>
                <div className="bar"><span style={{ width: `${(100 * l.tryons) / max}%` }} /></div>
              </div>
            </li>
          ))}
          {!ranked.length && <li><span /><p className="muted">Add looks in the studio and share the show to see demand here.</p></li>}
        </ol>
        <aside>
          <h2>Just now</h2>
          <ul className="feed">
            {data.recent.map((r, i) => <li key={r.at + i} className={i === 0 ? 'new' : ''}>{time(r.at)} · {r.lookName}{r.detail ? `, ${r.detail}` : ''}</li>)}
            {!data.recent.length && <li className="muted">Nothing yet.</li>}
          </ul>
        </aside>
      </div>
      {data.reservations.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <h2>Reservations</h2>
          <div className="resbox" tabIndex={0} role="region" aria-label="Reservations"><table className="res">
            <thead><tr><th>Look</th><th>Size</th><th>Name</th><th>Contact</th><th>Time</th></tr></thead>
            <tbody>{data.reservations.map((r) => <tr key={r.id}><td>{r.lookName}</td><td>{r.size}</td><td>{r.name}</td><td>{r.contact}</td><td>{time(r.at)}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </Chrome>
  );
}
