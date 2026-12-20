import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Chrome, usePageTitle } from '../ui/Chrome';

export function Home() {
  usePageTitle('');
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErr('');
    try {
      const { show, adminToken } = await api.createShow(String(f.get('title')), String(f.get('designer')));
      localStorage.setItem(`fr-token-${show.slug}`, adminToken);
      nav(`/d/${show.slug}#token=${adminToken}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Chrome>
      <section className="home">
        <div>
          <h1 className="display">Every guest in the front row</h1>
          <p className="lede">Your guests scan a look as it walks, see themselves wearing it, and reserve it before the lights come up.</p>
          <ol className="howto">
            <li><b>I</b><span>Add your looks and print a QR card for each one.</span></li>
            <li><b>II</b><span>Guests scan, take a photo, and see the look on themselves.</span></li>
            <li><b>III</b><span>They reserve their size, and you watch demand come in live.</span></li>
          </ol>
        </div>
        <form onSubmit={submit}>
          <h2>Open a show</h2>
          <label className="field"><span>Your name or label</span><input name="designer" required maxLength={80} autoComplete="organization" /></label>
          <label className="field"><span>Show title</span><input name="title" required maxLength={80} placeholder="Lagos SS27" /></label>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn primary" disabled={busy}>{busy ? 'Opening…' : 'Open the show'}</button>
          <p className="small muted">You get a private designer link. Keep it, because it is the only way back to your studio.</p>
        </form>
      </section>
    </Chrome>
  );
}
