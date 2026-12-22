import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { HERO_IS_AI, HERO_PHOTOS, placeHero, slicesOf } from '../heroPhotos';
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

const LAPTOP = slicesOf(HERO_PHOTOS);
const PHONE = slicesOf(HERO_PHOTOS.filter((p) => p.phone));

/** Several photos cut into one wide picture: all of them on a laptop, three on a phone or tablet. */
function SlantedCut() {
  return (
    <figure className="cut">
      <div className="slices">
        {LAPTOP.map(({ photo: p, start, share }, i) => {
          const { zoom, reach } = placeHero(p);
          const pi = PHONE.findIndex((s) => s.photo === p);
          const phone = PHONE[pi];
          const cls = ['slice', i === 0 && 'first', i === LAPTOP.length - 1 && 'last', !phone && 'wideonly', pi === 0 && 'pfirst', phone && pi === PHONE.length - 1 && 'plast'];
          return (
            <span key={p.src} className={cls.filter(Boolean).join(' ')} style={{ '--at': start, '--w': share, '--pat': phone?.start ?? 0, '--pw': phone?.share ?? 0 } as CSSProperties}>
              <img src={p.src} alt="" loading={phone ? 'eager' : 'lazy'} style={{ '--x': p.x, '--top': p.top, '--y': p.at, '--zoom': zoom, '--reach': reach } as CSSProperties} />
            </span>
          );
        })}
      </div>
      {HERO_IS_AI && <figcaption className="small muted">AI-generated try-ons on our house models</figcaption>}
    </figure>
  );
}
