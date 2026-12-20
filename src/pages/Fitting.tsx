import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PublicLook, PublicShow, TryonView } from '../../shared/types';
import { api, ApiError } from '../api';
import { Chrome, useMode, usePageTitle } from '../ui/Chrome';
import { NotFound } from './NotFound';

const pad = (n: number) => String(n).padStart(2, '0');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const STEPS = ['Pinning the hem', 'Pressing the seams', 'Checking the light', 'Curtain up'];

interface Kept { tryonId: string; lookId: string; n: number; name: string; resultUrl: string }

function useKept(slug: string) {
  const key = `fr-kept-${slug}`;
  const [kept, setKept] = useState<Kept[]>(() => {
    try { return JSON.parse(sessionStorage.getItem(key) || '[]'); } catch { return []; }
  });
  useEffect(() => sessionStorage.setItem(key, JSON.stringify(kept)), [key, kept]);
  return [kept, setKept] as const;
}

export function Fitting() {
  const { slug = '', lookId = '' } = useParams();
  const nav = useNavigate();
  const mode = useMode();
  const [show, setShow] = useState<PublicShow | null>(null);
  const [missing, setMissing] = useState(false);
  const [selfie, setSelfie] = useState<{ file: File; url: string } | null>(null);
  const [consent, setConsent] = useState(false);
  const [chosen, setChosen] = useState<string | null>(lookId || null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<{ step: number; message: string } | null>(null);
  const [fitting, setFitting] = useState<{ pct: number; label: string; queue: number | null } | null>(null);
  const [result, setResult] = useState<{ view: TryonView; look: PublicLook } | null>(null);
  const [reserving, setReserving] = useState<{ look: PublicLook; tryonId?: string } | null>(null);
  const [walking, setWalking] = useState(false);
  const [kept, setKept] = useKept(slug);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const look = useMemo(() => show?.looks.find((l) => l.id === chosen) || null, [show, chosen]);
  usePageTitle(look ? `Try on ${look.name}` : show?.title || '');

  useEffect(() => {
    api.show(slug).then(setShow).catch((e) => e instanceof ApiError && e.status === 404 && setMissing(true));
  }, [slug]);
  useEffect(() => {
    const h = cards.current[step]?.querySelector('h2') as HTMLElement | null;
    if (h) { h.tabIndex = -1; setTimeout(() => h.focus({ preventScroll: true }), reduced() ? 0 : 700); }
  }, [step]);
  if (missing) return <NotFound what="show" />;

  const advance = (to: number) => setTimeout(() => setStep(to), reduced() ? 100 : 650);

  function pickSelfie(file: File | undefined) {
    if (!file) return;
    if (selfie) URL.revokeObjectURL(selfie.url);
    setSelfie({ file, url: URL.createObjectURL(file) });
    setError(null);
    advance(chosen ? 2 : 1);
  }

  function pickLook(id: string) {
    setChosen(id);
    nav(`/s/${slug}/look/${id}`, { replace: true });
    setError(null);
    advance(2);
  }

  async function wear() {
    if (!selfie || !look) return;
    setError(null);
    setFitting({ pct: 0, label: 'Joining the fitting room', queue: null });
    const fd = new FormData();
    fd.append('selfie', selfie.file);
    fd.append('show', slug);
    fd.append('lookId', look.id);
    fd.append('consent', String(consent));
    const t0 = Date.now();
    const expected = mode === 'live' ? 22000 : 8000;
    try {
      let view = await api.startTryon(fd);
      while (view.status === 'queued' || view.status === 'running') {
        await new Promise((r) => setTimeout(r, 1200));
        view = await api.tryon(view.id);
        const running = view.status === 'running';
        const e = (Date.now() - t0) / expected;
        const pct = Math.min(94, Math.round(100 * (1 - Math.exp(-2.2 * e))));
        setFitting({ pct, label: running || !view.queuePosition ? STEPS[Math.min(3, Math.floor(e * 3))] : 'In the queue', queue: view.queuePosition });
      }
      if (view.status === 'failed' || !view.resultUrl) {
        const back = view.error?.code === 'PERSON_PHOTO_REJECTED' ? 0 : 2;
        setFitting(null);
        setError({ step: back, message: view.error?.message || 'The fitting did not work. Try again.' });
        setStep(back);
        return;
      }
      await new Promise<void>((res) => { const i = new Image(); i.onload = i.onerror = () => res(); i.src = view.resultUrl!; });
      setFitting({ pct: 100, label: 'Curtain up', queue: null });
      await new Promise((r) => setTimeout(r, reduced() ? 50 : 450));
      setFitting(null);
      setResult({ view, look });
    } catch (e) {
      setFitting(null);
      const err = e as ApiError;
      const back = err.code === 'CONSENT_REQUIRED' || err.code === 'UNSUPPORTED_IMAGE' || err.code === 'IMAGE_TOO_LARGE' ? 0 : 2;
      setError({ step: back, message: err.message });
      setStep(back);
    }
  }

  function nextLook() {
    setResult(null);
    setChosen(null);
    nav(`/s/${slug}`.replace(/$/, ''), { replace: true });
    nav(`/s/${slug}/look/`, { replace: true });
    setStep(1);
  }

  function keep() {
    if (!result) return;
    const { view, look } = result;
    setKept((k) => [...k.filter((x) => x.tryonId !== view.id), { tryonId: view.id, lookId: look.id, n: look.n, name: look.name, resultUrl: view.resultUrl! }]);
    nextLook();
  }

  const pos = (i: number) => (i < step ? 'gone' : i === step ? 'front' : 'behind');
  const cardProps = (i: number) => ({
    ref: (el: HTMLElement | null) => { cards.current[i] = el; },
    'data-pos': pos(i),
    style: { ['--d' as string]: Math.max(0, i - step), zIndex: 10 - i },
    inert: i !== step,
    'aria-hidden': i !== step,
  });

  return (
    <Chrome nav={<Link to={`/s/${slug}`}>All looks</Link>}>
      <div className="fitting">
        <div className="side">
          <section className="intro">
            <h1 className="display">Step into the look</h1>
            <p className="lede">{show ? `${show.title} by ${show.designerName}. Add a photo of yourself, choose a look, and see it on you.` : ''}</p>
            <ol className="steps">
              {['You', 'The look', 'Wear'].map((s, i) => (
                <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}><span className="num">{['I', 'II', 'III'][i]}</span>{s}</li>
              ))}
            </ol>
          </section>
          <section className="myshow" aria-labelledby="myshow-h">
            <div className="head"><h2 id="myshow-h">Your show</h2><span className="small muted">{kept.length} look{kept.length === 1 ? '' : 's'} kept</span></div>
            <ol className="kept">
              {kept.length ? kept.map((k) => (
                <li key={k.tryonId}>
                  <img src={k.resultUrl} alt={`AI-generated preview of you wearing ${k.name}`} />
                  Look {pad(k.n)}
                  <button className="x" aria-label={`Remove look ${pad(k.n)}`} onClick={() => setKept((all) => all.filter((x) => x.tryonId !== k.tryonId))}>×</button>
                </li>
              )) : <li className="none">Looks you keep line up here. Keep two or more to walk your own show.</li>}
            </ol>
            <button className="btn primary" disabled={kept.length < 2} onClick={() => setWalking(true)}>Walk the show</button>
          </section>
        </div>

        <div className="stack" aria-live="polite">
          <article className="card" {...cardProps(0)} aria-label="Step 1, your photo">
            <div className="cardhead"><h2>You</h2><span className="cardno">01 / 03</span></div>
            <div className="view">
              {selfie ? <><img src={selfie.url} alt="Your photo" /><span className="picked">Photo added</span></> : <p className="ph">A photo of you, head to knees, facing the camera</p>}
            </div>
            <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>I am over 18 and agree to my photo being sent to Clothsy to make this preview. It is deleted from Front Row once the preview is made.</span></label>
            {error?.step === 0 && <p className="err" role="alert">{error.message}</p>}
            <label className="btn primary file" aria-disabled={!consent} style={consent ? undefined : { opacity: 0.4, pointerEvents: 'none' }}>
              {selfie ? 'Use a different photo' : 'Add your photo'}
              <input type="file" accept="image/*" disabled={!consent} onChange={(e) => { pickSelfie(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </article>

          <article className="card" {...cardProps(1)} aria-label="Step 2, choose a look">
            <div className="cardhead"><h2>The look</h2><span className="cardno">02 / 03</span></div>
            <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(0)}>Change your photo</button>
            <div className="view">
              {look ? <><img src={look.imageUrl} alt={look.name} /><span className="picked">Look {pad(look.n)}</span></> : <p className="ph">Pick a look from the show</p>}
            </div>
            <div className="rail" role="group" aria-label="Looks in this show">
              {show?.looks.map((l) => (
                <button key={l.id} aria-pressed={l.id === chosen} onClick={() => pickLook(l.id)} aria-label={`Look ${l.n}, ${l.name}`}>
                  <img src={l.imageUrl} alt="" loading="lazy" /><span>Look {pad(l.n)}</span>
                </button>
              ))}
            </div>
          </article>

          <article className="card" {...cardProps(2)} aria-label="Step 3, wear it">
            <div className="cardhead"><h2>Fitting</h2><span className="cardno">03 / 03</span></div>
            <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(1)}>Change the look</button>
            <div className="pair">
              <div>{selfie && <img src={selfie.url} alt="Your photo" />}</div>
              <span className="plus" aria-hidden="true">+</span>
              <div>{look && <img src={look.imageUrl} alt={look.name} />}</div>
            </div>
            {error?.step === 2 && <p className="err" role="alert">{error.message}</p>}
            <button className="btn primary big" disabled={!selfie || !look || !consent || !!fitting} onClick={wear}>Wear it</button>
            <p className="hint">{look ? `${look.name}${look.price ? `, ${look.price}` : ''}. ` : ''}The fitting takes about 20 seconds.</p>
          </article>
        </div>
      </div>

      {fitting && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Your fitting is in progress">
          <p className="ldk">Final fittings</p>
          <div className="ldbar" role="progressbar" aria-valuenow={fitting.pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${fitting.pct}%` }} /></div>
          <div className="ldrow">
            <p className="ldstep">{fitting.queue ? `${fitting.queue === 1 ? 'You are next' : `${fitting.queue - 1} guests ahead of you`}` : fitting.label}</p>
            <span className="ldpct">{fitting.pct}%</span>
          </div>
        </div>
      )}

      {result && <Reveal result={result} onKeep={keep} onAnother={nextLook} onReserve={() => setReserving({ look: result.look, tryonId: result.view.id })} />}
      {reserving && <Reserve slug={slug} {...reserving} onClose={() => setReserving(null)} />}
      {walking && kept.length > 1 && <Runway kept={kept} onClose={() => setWalking(false)} />}
    </Chrome>
  );
}

function Reveal({ result, onKeep, onAnother, onReserve }: { result: { view: TryonView; look: PublicLook }; onKeep: () => void; onAnother: () => void; onReserve: () => void }) {
  const [confetti, setConfetti] = useState<{ x: number; y: number; r: number; d: number; c: string }[]>([]);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    if (reduced()) return;
    const cols = ['var(--acc)', '#f3eee6', '#17130f', '#8a9dff'];
    const t = setTimeout(() => setConfetti(Array.from({ length: 28 }, (_, i) => ({ x: (Math.random() * 2 - 1) * 40, y: -20 - Math.random() * 40, r: Math.random() * 720, d: Math.random() * 0.3, c: cols[i % 4] }))), 1350);
    return () => clearTimeout(t);
  }, []);
  const { view, look } = result;
  return (
    <div className="ov play" role="dialog" aria-modal="true" aria-labelledby="rv-h" onKeyDown={(e) => e.key === 'Escape' && onAnother()}>
      <p className="rvnum rise" id="rv-h">Look {pad(look.n)}</p>
      <div className="stage">
        <img src={view.resultUrl!} alt={`AI-generated preview of you wearing ${look.name}`} />
        <span className="valance" aria-hidden="true" /><span className="cur l" aria-hidden="true" /><span className="cur r" aria-hidden="true" />
      </div>
      <p className="rvname rise">{look.name}{look.price ? `, ${look.price}` : ''}</p>
      <p className="cap rise">{view.demo ? 'Demo mode: no try-on was made, so this shows your photo with the look pinned beside it.' : 'AI-generated try-on. The real fit may differ.'}</p>
      <div className="acts rise">
        <button ref={first} className="btn primary" onClick={onReserve}>Reserve this look</button>
        <button className="btn" onClick={onKeep}>Add to my show</button>
        <button className="btn" onClick={onAnother}>Try another look</button>
      </div>
      <div className="fx" aria-hidden="true">{confetti.map((c, i) => <i key={i} style={{ ['--x' as string]: `${c.x}vw`, ['--y' as string]: `${c.y}vh`, ['--r' as string]: `${c.r}deg`, ['--d' as string]: `${c.d}s`, background: c.c }} />)}</div>
    </div>
  );
}

function Reserve({ slug, look, tryonId, onClose }: { slug: string; look: PublicLook; tryonId?: string; onClose: () => void }) {
  const [size, setSize] = useState(look.sizes.length === 1 ? look.sizes[0] : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!size) return setErr('Pick a size.');
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErr('');
    try {
      await api.reserve(slug, { lookId: look.id, size, name: String(f.get('name')), contact: String(f.get('contact')), tryonId });
      setDone(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="ov" role="dialog" aria-modal="true" aria-labelledby="res-h" style={{ zIndex: 25 }} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      {done ? (
        <div className="sheet" style={{ textAlign: 'center', justifyItems: 'center' }}>
          <p className="rvnum" id="res-h">Reserved</p>
          <p>Look {pad(look.n)}, {look.name}, in {size}. The designer will contact you about payment and pickup.</p>
          <button className="btn primary" onClick={onClose} autoFocus>Back to the show</button>
        </div>
      ) : (
        <form className="sheet" onSubmit={submit}>
          <h2 id="res-h" style={{ margin: 0, fontSize: 34 }}>Reserve Look {pad(look.n)}</h2>
          <p className="muted" style={{ margin: 0 }}>{look.name}{look.price ? `, ${look.price}` : ''}. Reserving costs nothing now. The designer will reach out to you.</p>
          <div className="sizes" role="group" aria-label="Size">
            {look.sizes.map((s) => <button type="button" key={s} aria-pressed={s === size} onClick={() => setSize(s)}>{s}</button>)}
          </div>
          <label className="field"><span>Your name</span><input name="name" required maxLength={80} autoComplete="name" autoFocus /></label>
          <label className="field"><span>Phone or email</span><input name="contact" required maxLength={120} autoComplete="email" /></label>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="row"><button className="btn primary" disabled={busy}>{busy ? 'Reserving…' : 'Reserve'}</button><button type="button" className="btn" onClick={onClose}>Not now</button></div>
        </form>
      )}
    </div>
  );
}

function Runway({ kept, onClose }: { kept: Kept[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(!reduced());
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setI((x) => (x + 1) % kept.length), 2800);
    return () => clearInterval(t);
  }, [playing, kept.length]);
  const k = kept[i];
  const go = (d: number) => setI((x) => (x + d + kept.length) % kept.length);
  return (
    <div className="ov" role="dialog" aria-modal="true" aria-label="Your mini fashion show"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') onClose(); }}>
      <div className="rwwrap">
        <div className="rwslide" key={k.tryonId + i}><img src={k.resultUrl} alt={`AI-generated preview of you wearing ${k.name}`} /></div>
        <div className="rwside">
          <p className="rwnum">Look {pad(i + 1)} of {pad(kept.length)}</p>
          <p className="rwname">{k.name}</p>
          <div className="dots">{kept.map((x, j) => <span key={x.tryonId} className={j === i ? 'on' : ''} />)}</div>
          <div className="rwctl">
            <button aria-label="Previous look" onClick={() => go(-1)}>‹</button>
            <button onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
            <button aria-label="Next look" onClick={() => go(1)}>›</button>
            <button ref={close} onClick={onClose}>Close show</button>
          </div>
        </div>
      </div>
    </div>
  );
}
