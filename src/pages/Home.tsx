import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { HERO_IS_AI, HERO_PHOTOS, placeHero } from '../heroPhotos';
import { Chrome, usePageTitle } from '../ui/Chrome';

const SAMPLE_KEY = 'fr-sample-show';

export function Home() {
  usePageTitle('');
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const opening = useRef(false); // a double tap still opens one show

  // Each visitor gets a sample show of their own, and the same one again when they come back.
  async function tryIt() {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setErr('');
    try {
      let slug = localStorage.getItem(SAMPLE_KEY);
      if (slug) {
        const show = await api.show(slug).catch((e) => {
          if (e instanceof ApiError && e.status === 404) return null;
          throw e;
        });
        if (!show?.looks.length) slug = null;
      }
      if (!slug) {
        const { show, adminToken } = await api.sampleShow();
        slug = show.slug;
        localStorage.setItem(`fr-token-${slug}`, adminToken);
        localStorage.setItem(SAMPLE_KEY, slug);
      }
      nav(`/s/${slug}/look`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
      opening.current = false;
    }
  }

  // This page is dark in both themes, so the phone's browser bar follows it.
  useEffect(() => {
    const bar = document.createElement('meta');
    bar.name = 'theme-color';
    bar.content = '#12110f';
    document.head.prepend(bar);
    return () => bar.remove();
  }, []);

  return (
    <Chrome>
      <section className="hero">
        <SlantedCut />
        <div className="herotext">
          <h1 className="display">Every guest in the front row</h1>
          <div>
            <p className="lede">Scan a look as it walks, see yourself wearing it, and reserve it on the spot.</p>
            <div className="heroacts">
              <button type="button" className="btn primary big" disabled={busy} onClick={tryIt}>{busy ? 'Opening…' : 'Try Front Row'}</button>
              <Link className="linkbtn" to="/open">Open your own show</Link>
            </div>
            {err && <p className="err" role="alert">{err}</p>}
          </div>
        </div>
      </section>
    </Chrome>
  );
}

/** Several photos cut into one wide picture: six slices on a laptop, three on a phone or tablet. */
function SlantedCut() {
  let phoneIndex = 0;
  const onPhone = HERO_PHOTOS.filter((p) => p.phone).length;
  return (
    <figure className="cut">
      <div className="slices" style={{ '--n': HERO_PHOTOS.length, '--pn': onPhone } as CSSProperties}>
        {HERO_PHOTOS.map((p, i) => {
          const { y, zoom, reach } = placeHero(p, i);
          const pi = p.phone ? phoneIndex++ : -1;
          const cls = ['slice', i === 0 && 'first', i === HERO_PHOTOS.length - 1 && 'last', !p.phone && 'wideonly', pi === 0 && 'pfirst', p.phone && pi === onPhone - 1 && 'plast'];
          return (
            <span key={p.src} className={cls.filter(Boolean).join(' ')} style={{ '--i': i, '--pi': pi } as CSSProperties}>
              <img src={p.src} alt="" loading={p.phone ? 'eager' : 'lazy'} style={{ '--x': p.x, '--top': p.top, '--y': y, '--zoom': zoom, '--reach': reach } as CSSProperties} />
            </span>
          );
        })}
      </div>
      {HERO_IS_AI && <figcaption className="small muted">AI-generated try-ons on our house models</figcaption>}
    </figure>
  );
}
