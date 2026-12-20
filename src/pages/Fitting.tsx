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
  const [selfie, setSelfie] = useState<{ file: File; url: string; sample?: boolean } | null>(null);
  const [consent, setConsent] = useState(false);
  const [chosen, setChosen] = useState<string | null>(lookId || null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<{ step: number; message: string } | null>(null);
  const [fitting, setFitting] = useState<{ pct: number; label: string; queue: number | null } | null>(null);
  const [result, setResult] = useState<{ view: TryonView; look: PublicLook } | null>(null);
  const [reserving, setReserving] = useState<{ look: PublicLook; tryonId?: string } | null>(null);
  const [walking, setWalking] = useState(false);
  const [kept, setKept] = useKept(slug);
  const [coach, setCoach] = useState<number | null>(null);
  useEffect(() => {
    let seen = true;
    try { seen = localStorage.getItem('fr-coached') === '1'; } catch { /* private mode */ }
    if (!seen) { const t = setTimeout(() => setCoach(0), reduced() ? 0 : 1400); return () => clearTimeout(t); }
  }, []);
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

  function pickSelfie(file: File | undefined, sample = false) {
    if (!file) return;
    if (selfie) URL.revokeObjectURL(selfie.url);
    setSelfie({ file, url: URL.createObjectURL(file), sample });
    setError(null);
    advance(chosen ? 2 : 1);
  }

  async function useSampleModel() {
    try {
      const blob = await (await fetch('/samples/model.jpg')).blob();
      pickSelfie(new File([blob], 'sample-model.jpg', { type: 'image/jpeg' }), true);
    } catch {
      setError({ step: 0, message: 'Could not load our model just now. Try again, or add your own photo.' });
    }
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
    fd.append('consent', String(consent || !!selfie.sample));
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
    <Chrome nav={<><button type="button" className="howbtn" onClick={() => { setStep(0); setCoach(0); }}>How it works</button><Link to={`/s/${slug}`}>All looks</Link></>}>
      <div className="fitting">
        <div className="side">
          <section className="intro">
            <h1 className="display">Step into <span className="script ink">the look</span></h1>
            {show && <p className="lede">{show.title}, {show.designerName}</p>}
          </section>
          <section className="myshow" aria-labelledby="myshow-h">
            <div className="head"><h2 id="myshow-h">Your show</h2><span className="small muted">{kept.length}</span></div>
            <ol className="kept">
              {kept.length ? kept.map((k) => (
                <li key={k.tryonId}>
                  <img src={k.resultUrl} alt={`AI-generated preview of you wearing ${k.name}`} />
                  Look {pad(k.n)}
                  <button className="x" aria-label={`Remove look ${pad(k.n)}`} onClick={() => setKept((all) => all.filter((x) => x.tryonId !== k.tryonId))}>×</button>
                </li>
              )) : <li className="none">Keep two looks to walk your show.</li>}
            </ol>
            <button className="btn primary" disabled={kept.length < 2} onClick={() => setWalking(true)}>Walk the show</button>
          </section>
        </div>

        <div className="stack" aria-live="polite">
          <article className="card" {...cardProps(0)} aria-label="Step 1, your photo">
            <div className="cardhead"><h2>You</h2><span className="cardno">I</span></div>
            <div className="view">
              {selfie ? <><img src={selfie.url} alt={selfie.sample ? 'Sample model' : 'Your photo'} /><span className="picked">{selfie.sample ? 'Our model' : 'Photo added'}</span></> : <p className="ph">Head to knees, facing the camera</p>}
            </div>
            <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>I'm over 18 and agree to my photo being sent to Clothsy for this preview. Front Row deletes it afterwards.</span></label>
            {error?.step === 0 && <p className="err" role="alert">{error.message}</p>}
            <label className="btn primary file" aria-disabled={!consent} style={consent ? undefined : { opacity: 0.4, pointerEvents: 'none' }}>
              {selfie ? 'Use a different photo' : 'Add your photo'}
              <input type="file" accept="image/*" disabled={!consent} onChange={(e) => { pickSelfie(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <button type="button" className="btn" onClick={useSampleModel}>Use our model</button>
          </article>

          <article className="card" {...cardProps(1)} aria-label="Step 2, choose a look">
            <div className="cardhead"><h2>Look</h2><span className="cardno">II</span></div>
            <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(0)}>Change your photo</button>
            <div className="view">
              {look ? <><img src={look.imageUrl} alt={look.name} /><span className="picked">Look {pad(look.n)}</span></> : <p className="ph">Choose a look</p>}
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
            <div className="cardhead"><h2>Wear</h2><span className="cardno">III</span></div>
            <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(1)}>Change the look</button>
            <div className="pair">
              <div>{selfie && <img src={selfie.url} alt={selfie.sample ? 'Sample model' : 'Your photo'} />}</div>
              <span className="plus" aria-hidden="true">+</span>
              <div>{look && <img src={look.imageUrl} alt={look.name} />}</div>
            </div>
            {error?.step === 2 && <p className="err" role="alert">{error.message}</p>}
            <button className="btn primary big" disabled={!selfie || !look || !(consent || selfie.sample) || !!fitting} onClick={wear}>Wear it</button>
            {look && <p className="hint">{look.name}{look.price ? `, ${look.price}` : ''}</p>}
          </article>
        </div>
      </div>

      {fitting && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Your fitting is in progress">
          <p className="ldk"><span className="ink">Final fittings</span></p>
          <div className="ldbar" role="progressbar" aria-valuenow={fitting.pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${fitting.pct}%` }} /></div>
          <div className="ldrow">
            <p className="ldstep">{fitting.queue ? `${fitting.queue === 1 ? 'You are next' : `${fitting.queue - 1} guests ahead of you`}` : fitting.label}</p>
            <span className="ldpct">{fitting.pct}%</span>
          </div>
        </div>
      )}

      {result && <Reveal result={result} onKeep={keep} onAnother={nextLook} onReserve={() => setReserving({ look: result.look, tryonId: result.view.id })} />}
      {reserving && <Reserve slug={slug} {...reserving} onClose={() => setReserving(null)} />}
      {coach != null && <Walkthrough at={coach} cards={cards.current} onNext={(i) => setCoach(i)} onEnd={() => { setCoach(null); try { localStorage.setItem('fr-coached', '1'); } catch { /* private mode */ } }} />}
      {walking && kept.length > 1 && <Runway kept={kept} onClose={() => setWalking(false)} />}
    </Chrome>
  );
}

function Reveal({ result, onKeep, onAnother, onReserve }: { result: { view: TryonView; look: PublicLook }; onKeep: () => void; onAnother: () => void; onReserve: () => void }) {
  const [fx, setFx] = useState<{ flashes: { l: number; t: number; d: number }[]; foil: { l: number; w: number; s: number; z: number; t: number; d: number }[] } | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    if (reduced()) return;
    const t = setTimeout(() => setFx({
      flashes: Array.from({ length: 9 }, (_, i) => ({ l: (i % 2 ? 92 : 8) + Math.random() * 8 - 4, t: 20 + Math.random() * 60, d: i * 0.13 + Math.random() * 0.08 })),
      foil: Array.from({ length: 34 }, () => ({ l: Math.random() * 100, w: 5 + Math.random() * 6, s: Math.random() * 6 - 3, z: Math.random() * 180, t: 2.6 + Math.random() * 1.8, d: 0.2 + Math.random() * 0.9 })),
    }), 1900);
    const u = setTimeout(() => setFx(null), 7200);
    return () => { clearTimeout(t); clearTimeout(u); };
  }, []);
  const { view, look } = result;
  return (
    <div className="ov play" role="dialog" aria-modal="true" aria-labelledby="rv-h" onKeyDown={(e) => e.key === 'Escape' && onAnother()}>
      <p className="rvnum rise" id="rv-h">Look {pad(look.n)}</p>
      <div className="stage">
        <img src={view.resultUrl!} alt={`AI-generated preview of you wearing ${look.name}`} />
        <span className="valance" aria-hidden="true" /><span className="cur l" aria-hidden="true"><i /></span><span className="cur r" aria-hidden="true"><i /></span>
      </div>
      <p className="rvname rise">{look.name}{look.price ? `, ${look.price}` : ''}</p>
      <p className="cap rise">{view.demo ? 'Demo mode: no try-on was made, so this shows your photo with the look pinned beside it.' : 'AI-generated try-on. The real fit may differ.'}</p>
      <div className="acts rise">
        <button ref={first} className="btn primary" onClick={onReserve}>Reserve this look</button>
        <button className="btn" onClick={onKeep}>Add to my show</button>
        <button className="btn" onClick={onAnother}>Try another look</button>
      </div>
      {fx && <div className="fx go" aria-hidden="true">
        {fx.flashes.map((f, i) => <span key={'f' + i} className="flash" style={{ left: `${f.l}vw`, top: `${f.t}vh`, ['--d' as string]: `${f.d}s` }} />)}
        {fx.foil.map((f, i) => <i key={i} className="foil" style={{ left: `${f.l}vw`, ['--w' as string]: `${f.w}px`, ['--s' as string]: `${f.s}vw`, ['--z' as string]: `${f.z}deg`, ['--t' as string]: `${f.t}s`, ['--d' as string]: `${f.d}s` }} />)}
      </div>}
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

const COACH = [
  { card: 0, text: 'Start with a photo of yourself, head to knees.' },
  { card: 1, text: 'Then pick a look. Each card slides away once you choose.' },
  { card: 2, text: 'Press Wear it. The curtain opens on you in the look.' },
  { card: -1, text: 'Keep the looks you love, then walk your own show.' },
];

function Walkthrough({ at, cards, onNext, onEnd }: { at: number; cards: (HTMLElement | null)[]; onNext: (i: number) => void; onEnd: () => void }) {
  const [box, setBox] = useState<DOMRect | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  const step = COACH[at];
  useEffect(() => {
    const el = step.card >= 0 ? cards[0]?.parentElement : document.querySelector('.myshow');
    const place = () => el && setBox(el.getBoundingClientRect());
    el?.scrollIntoView?.({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    place();
    const t = setTimeout(place, 400);
    addEventListener('resize', place);
    next.current?.focus();
    return () => { clearTimeout(t); removeEventListener('resize', place); };
  }, [at, step.card, cards]);
  if (!box) return null;
  const pad = 8, tw = Math.min(320, innerWidth - 32), wide = innerWidth >= 960 && box.left > tw + 40;
  const left = wide ? box.left - tw - 28 : Math.min(Math.max(16, box.left), innerWidth - tw - 16);
  const top = wide ? Math.max(16, box.top + 24) : box.bottom + 186 < innerHeight ? box.bottom + 16 : Math.max(16, box.top + 24);
  return (
    <div className="coach" role="dialog" aria-modal="true" aria-labelledby="coach-t" onKeyDown={(e) => e.key === 'Escape' && onEnd()}>
      <div className="hole" style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2 }} />
      <div className="tip" style={{ left, top, width: tw }}>
        <p className="tipn">{['One', 'Two', 'Three', 'Four'][at]}</p>
        <p className="tipt" id="coach-t">{step.text}</p>
        <div className="row">
          <button ref={next} className="btn primary" onClick={() => (at < COACH.length - 1 ? onNext(at + 1) : onEnd())}>{at < COACH.length - 1 ? 'Next' : 'Begin'}</button>
          <button className="btn" onClick={onEnd}>Skip</button>
        </div>
      </div>
    </div>
  );
}
