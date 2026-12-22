import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { presetImage, type PresetId } from '../../shared/presets';
import { api, ApiError } from '../api';
import { Chrome, usePageTitle } from '../ui/Chrome';

const OPENING: PresetId[] = ['wrap', 'print', 'kaftan'];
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

  return (
    <Chrome>
      <section className="hero">
        <div className="herotext">
          <h1 className="display">Every guest in the front row</h1>
          <p className="lede">Scan a look as it walks, see yourself wearing it, and reserve it on the spot.</p>
          <div className="heroacts">
            <button type="button" className="btn primary big" disabled={busy} onClick={tryIt}>{busy ? 'Opening…' : 'Try Front Row'}</button>
            <Link className="linkbtn" to="/open">Open your own show</Link>
          </div>
          {err && <p className="err" role="alert">{err}</p>}
        </div>
        <figure className="opening">
          <div className="openstage">
            {OPENING.map((id) => <img key={id} src={presetImage(id, 'walk')} width={480} height={640} alt="" />)}
            <span className="valance" aria-hidden="true" /><span className="cur l" aria-hidden="true"><i /></span><span className="cur r" aria-hidden="true"><i /></span>
          </div>
          <figcaption className="small muted">AI-generated try-ons on our house models</figcaption>
        </figure>
      </section>
    </Chrome>
  );
}
