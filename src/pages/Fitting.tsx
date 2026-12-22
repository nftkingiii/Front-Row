import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PublicLook, TryonView } from '../../shared/types';
import { api, ApiError } from '../api';
import { Chrome, useMode, usePageTitle } from '../ui/Chrome';
import { LoadError } from '../ui/LoadError';
import { useDialog } from '../ui/useDialog';
import { useShow } from '../ui/useShow';
import { NotFound } from './NotFound';
import { POSES, PRESETS, houseModelImage, presetImage, type HouseModel, type Pose, type PresetId } from '../../shared/presets';

const pad = (n: number) => String(n).padStart(2, '0');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const CARDS = ['Step 1, your photo', 'Step 2, choose a look', 'Step 3, wear it'];
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const AI_CAPTION = 'AI-generated try-on';
const DEMO_CAPTION = 'Demo picture, no try-on was made';
const STEPS = ['Pinning the hem', 'Pressing the seams', 'Checking the light', 'Curtain up'];

interface Kept { tryonId: string; lookId: string; n: number; name: string; resultUrl: string; walkUrl?: string; demo?: boolean }
interface Result { view: TryonView | null; look: PublicLook; preset?: PresetId }

const took = (ms: number) => (ms < 60000 ? `${(ms / 1000).toFixed(1)} seconds` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);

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
  const { show, missing, failed, load } = useShow(slug);
  const [selfie, setSelfie] = useState<{ file: File; url: string; who?: HouseModel } | null>(null);
  const [consent, setConsent] = useState(false);
  const [askConsent, setAskConsent] = useState(false);
  const consentBox = useRef<HTMLInputElement>(null);
  const pickerBtn = useRef<HTMLButtonElement>(null);
  const [chosen, setChosen] = useState<string | null>(lookId || null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<{ step: number; message: string } | null>(null);
  const [fitting, setFitting] = useState<{ pct: number; label: string; queue: number | null } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [reserving, setReserving] = useState<{ look: PublicLook; tryonId?: string } | null>(null);
  const [reserved, setReserved] = useState<string[]>([]);
  const [walking, setWalking] = useState(false);
  const [kept, setKept] = useKept(slug);
  const [coach, setCoach] = useState<number | 'welcome' | null>(null);
  const [picker, setPicker] = useState(false);
  const advT = useRef<number | undefined>(undefined);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    let seen = true;
    try { seen = localStorage.getItem('fr-coached') === '1'; } catch { /* private mode */ }
    if (!seen) { const t = setTimeout(() => setCoach('welcome'), reduced() ? 0 : 900); return () => clearTimeout(t); }
  }, []);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const look = useMemo(() => show?.looks.find((l) => l.id === chosen) || null, [show, chosen]);
  usePageTitle(look ? `Try on ${look.name}` : show?.title || '');

  // Move focus with the cards, but not on first load, when nothing has moved yet.
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    const h = cards.current[step]?.querySelector('h2') as HTMLElement | null;
    if (!h) return;
    h.tabIndex = -1;
    const t = setTimeout(() => h.focus({ preventScroll: true }), reduced() ? 0 : 700);
    return () => clearTimeout(t);
  }, [step]);
  // A house model only has photos in the looks made for them, so the other model's sample looks step aside.
  const suits = (l: PublicLook, who?: HouseModel) => !who || !l.preset || PRESETS[l.preset] === who;
  const rail = show?.looks.filter((l) => suits(l, selfie?.who)) || [];
  if (missing) return <NotFound what="show" />;

  // a short beat so the pick is seen before the card slides on
  const advance = (to: number) => { window.clearTimeout(advT.current); advT.current = window.setTimeout(() => setStep(to), reduced() ? 100 : 800); };
  const go = (to: number) => { window.clearTimeout(advT.current); setPicker(false); setStep(to); };

  function pickSelfie(file: File | undefined, who?: HouseModel) {
    if (!file) return;
    if (selfie) URL.revokeObjectURL(selfie.url);
    setSelfie({ file, url: URL.createObjectURL(file), who });
    setError(null);
    const ready = !!look && suits(look, who);
    if (look && !ready) setChosen(null);
    advance(ready ? 2 : 1);
  }

  function needConsent() {
    setPicker(false);
    setAskConsent(true);
    setError({ step: 0, message: 'Tick the box first, so we can use your photo.' });
    requestAnimationFrame(() => consentBox.current?.focus());
  }

  function closePicker() {
    setPicker(false);
    pickerBtn.current?.focus();
  }

  async function useHouseModel(who: HouseModel) {
    setPicker(false);
    try {
      const blob = await (await fetch(houseModelImage(who))).blob();
      pickSelfie(new File([blob], `house-model-${who}.jpg`, { type: 'image/jpeg' }), who);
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
    if (selfie.who && look.preset && PRESETS[look.preset] === selfie.who) return houseFitting(look, look.preset);
    setFitting({ pct: 0, label: 'Joining the fitting room', queue: null });
    const fd = new FormData();
    fd.append('selfie', selfie.file);
    fd.append('show', slug);
    fd.append('lookId', look.id);
    fd.append('consent', String(consent || !!selfie.who));
    const t0 = Date.now();
    const expected = mode === 'live' ? 22000 : 8000;
    try {
      let view = await api.startTryon(fd);
      let drops = 0;
      while (view.status === 'queued' || view.status === 'running') {
        await new Promise((r) => setTimeout(r, 1200));
        try {
          view = await api.tryon(view.id);
          drops = 0;
        } catch (e) {
          // venue wifi drops for a moment: keep the fitting going instead of losing it
          if ((e as ApiError).code !== 'NETWORK' || ++drops > 8) throw e;
          continue;
        }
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

  // Our house models already have photos in every sample look, so no try-on is spent on them.
  async function houseFitting(l: PublicLook, preset: PresetId) {
    const preload = Promise.all(POSES.map((p) => new Promise<void>((res) => { const i = new Image(); i.onload = i.onerror = () => res(); i.src = presetImage(preset, p.id); })));
    const dur = reduced() ? 300 : 2600, t0 = Date.now();
    while (Date.now() - t0 < dur) {
      const e = (Date.now() - t0) / dur;
      setFitting({ pct: Math.round(100 * (1 - Math.pow(1 - e, 1.6))), label: STEPS[Math.min(3, Math.floor(e * 4))], queue: null });
      await new Promise((r) => setTimeout(r, 80));
    }
    await preload;
    setFitting(null);
    setResult({ view: null, look: l, preset });
    // only a count for the designer's board, so the guest never waits on it
    api.houseTryon(slug, l.id).catch(() => {});
  }

  function nextLook(to = 1) {
    setResult(null);
    setChosen(null);
    nav(`/s/${slug}/look`, { replace: true });
    go(to);
  }

  function keep() {
    if (!result) return;
    const { view, look, preset } = result;
    const entry: Kept = preset
      ? { tryonId: `house-${look.id}`, lookId: look.id, n: look.n, name: look.name, resultUrl: presetImage(preset, 'front'), walkUrl: presetImage(preset, 'walk') }
      : { tryonId: view!.id, lookId: look.id, n: look.n, name: look.name, resultUrl: view!.resultUrl!, demo: view!.demo };
    setKept((k) => [...k.filter((x) => x.tryonId !== entry.tryonId), entry]);
    // back to the first card, so the guest can keep the model or change it
    nextLook(0);
  }

  const showConsent = !selfie?.who || askConsent;
  const pos = (i: number) => (i < step ? 'gone' : i === step ? 'front' : 'behind');
  const cardProps = (i: number) => ({
    ref: (el: HTMLElement | null) => { cards.current[i] = el; },
    'data-pos': pos(i),
    style: { ['--d' as string]: Math.max(0, i - step), zIndex: 10 - i },
    role: 'group',
    'aria-label': CARDS[i],
    inert: i !== step,
    'aria-hidden': i !== step,
  });

  return (
    <Chrome nav={<><button type="button" className="howbtn" onClick={() => { setStep(0); scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); setCoach(0); }}>How it works</button><Link to={`/s/${slug}`}>All looks</Link></>}>
      <div className="fitting">
        <div className="side">
          <section className="intro">
            <h1 className="display">Step into <span className="script ink">the look</span></h1>
            {show && <p className="lede">{show.title}, {show.designerName}</p>}
            {failed && <LoadError message={failed} onRetry={load} />}
          </section>
          <section className="myshow" aria-labelledby="myshow-h">
            <div className="head"><h2 id="myshow-h">Your show</h2><span className="small muted">{kept.length}</span></div>
            <ol className="kept">
              {kept.length ? kept.map((k) => (
                <li key={k.tryonId}>
                  <img src={k.resultUrl} alt={`${k.demo ? DEMO_CAPTION : AI_CAPTION}, ${k.name}`} />
                  Look {pad(k.n)}
                  <button className="x" aria-label={`Remove look ${pad(k.n)}`} onClick={() => setKept((all) => all.filter((x) => x.tryonId !== k.tryonId))}>×</button>
                </li>
              )) : <li className="none">Keep two looks to walk your show.</li>}
            </ol>
            {kept.length > 0 && <p className="keptcap">{kept.every((k) => k.demo) ? 'Demo pictures, no try-ons were made' : 'AI-generated try-ons'}</p>}
            <button className="btn primary" disabled={kept.length < 2} onClick={() => setWalking(true)}>Walk the show</button>
          </section>
        </div>

        <div
          className="stack"
          onDragStart={(e) => e.preventDefault()}
          onPointerDown={(e) => { if ((e.target as HTMLElement).closest('input,.check,.aipick')) return; swipeStart.current = { x: e.clientX, y: e.clientY }; }}
          onPointerCancel={() => { swipeStart.current = null; }}
          onPointerUp={(e) => {
            // swipe right (or drag on a laptop) to go back a card; left to go forward once that card is filled
            const s0 = swipeStart.current; swipeStart.current = null;
            if (!s0 || fitting) return;
            const dx = e.clientX - s0.x, dy = e.clientY - s0.y;
            if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.7) return;
            if (dx > 0 && step > 0) go(step - 1);
            else if (dx < 0 && step < 2 && (step === 0 ? selfie : look)) go(step + 1);
          }}
        >
          <article className="card" {...cardProps(0)}>
            <div className="cardhead"><h2>You</h2><span className="cardno">I</span></div>
            <div className="view">
              {selfie ? <><img src={selfie.url} alt={selfie.who ? 'Sample model' : 'Your photo'} /><span className="picked">{selfie.who ? 'Our model' : 'Photo added'}</span></> : <p className="ph">Stand back so we see you from head to knees, facing the camera</p>}
            </div>
            {showConsent && <label className="check"><input ref={consentBox} type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setError(null); }} />
              <span>I'm over 18 and agree to my photo being sent to Clothsy for this preview. Front Row deletes it afterwards.</span></label>}
            {error?.step === 0 && <p className="err" role="alert">{error.message}</p>}
            <div className={selfie ? 'pickrow has' : 'pickrow'}>
              {selfie && <button type="button" className="btn primary" onClick={() => go(look ? 2 : 1)}>Keep this model</button>}
              {!consent && <button type="button" className={selfie ? 'btn' : 'btn primary'} onClick={needConsent}>{selfie ? 'Upload a new photo' : 'Upload your own photo'}</button>}
              {consent && <label className={selfie ? 'btn file' : 'btn primary file'}>
                {selfie ? 'Upload a new photo' : 'Upload your own photo'}
                <input type="file" accept={PHOTO_TYPES} onChange={(e) => { setPicker(false); pickSelfie(e.target.files?.[0]); e.target.value = ''; }} />
              </label>}
              <button ref={pickerBtn} type="button" className="btn" aria-expanded={picker} aria-controls="aipick" onClick={() => setPicker((p) => !p)}>{selfie ? 'Use another AI model' : 'Pick an AI model'}</button>
            </div>
            {picker && (
              <div className="aipick" id="aipick" role="group" aria-labelledby="aipick-h" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closePicker(); } }}>
                <p className="aph" id="aipick-h">Pick an AI model</p>
                <div className="aiopts">
                  <button type="button" className="aiopt" autoFocus aria-pressed={selfie?.who === 'her'} aria-label="Female AI model" onClick={() => useHouseModel('her')}><img src={houseModelImage('her')} alt="" /><span>Female</span></button>
                  <button type="button" className="aiopt" aria-pressed={selfie?.who === 'him'} aria-label="Male AI model" onClick={() => useHouseModel('him')}><img src={houseModelImage('him')} alt="" /><span>Male</span></button>
                </div>
                <button type="button" className="linkbtn" style={{ justifySelf: 'center' }} onClick={closePicker}>Cancel</button>
              </div>
            )}
          </article>

          <article className="card" {...cardProps(1)}>
            <div className="cardhead"><h2>Look</h2><span className="cardno">II</span></div>
            <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => go(0)}>&lsaquo; Change your photo</button>
            <div className="view">
              {look ? <><img src={look.imageUrl} alt={look.name} /><span className="picked">Look {pad(look.n)}</span></> : <p className="ph">{show && !show.looks.length ? 'The looks for this show are not up yet.' : 'Choose a look'}</p>}
            </div>
            <div className="rail" role="group" aria-label="Looks in this show">
              {rail.map((l) => (
                <button key={l.id} aria-pressed={l.id === chosen} onClick={() => pickLook(l.id)} aria-label={`Look ${l.n}, ${l.name}`}>
                  <img src={l.imageUrl} alt="" loading="lazy" /><span>Look {pad(l.n)}</span>
                </button>
              ))}
            </div>
          </article>

          <article className="card" {...cardProps(2)}>
            <div className="cardhead"><h2>Wear</h2><span className="cardno">III</span></div>
            <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => go(1)}>&lsaquo; Change the look</button>
            <div className="pair">
              <div>{selfie && <img src={selfie.url} alt={selfie.who ? 'Sample model' : 'Your photo'} />}</div>
              <span className="plus" aria-hidden="true">+</span>
              <div>{look && <img src={look.imageUrl} alt={look.name} />}</div>
            </div>
            {error?.step === 2 && <p className="err" role="alert">{error.message}</p>}
            {selfie && !selfie.who && !consent && <p className="err">Tick the box on your photo card to go on.</p>}
            <button className="btn primary big" disabled={!selfie || !look || !(consent || selfie.who) || !!fitting} onClick={wear}>Wear it</button>
            {look && <p className="hint">{look.name}{look.price ? `, ${look.price}` : ''}</p>}
          </article>
        </div>
      </div>

      {fitting && <Loading {...fitting} />}

      {result && <Reveal result={result} live={mode === 'live'} reserved={reserved.includes(result.look.id)} onKeep={keep} onAnother={() => nextLook()} onReserve={() => setReserving({ look: result.look, tryonId: result.view?.id })} />}
      {reserving && <Reserve slug={slug} {...reserving} onDone={() => setReserved((ids) => [...ids, reserving.look.id])} onClose={() => setReserving(null)} />}
      {coach != null && <Walkthrough at={coach} cards={cards.current} onNext={(i) => setCoach(i)} onEnd={() => {
        setCoach(null);
        try { localStorage.setItem('fr-coached', '1'); } catch { /* private mode */ }
        scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }} />}
      {walking && kept.length > 1 && <Runway kept={kept} onClose={() => setWalking(false)} />}
    </Chrome>
  );
}

function Loading({ pct, label, queue }: { pct: number; label: string; queue: number | null }) {
  const box = useDialog<HTMLDivElement>();
  const ahead = queue === 1 ? 'You are next' : queue === 2 ? '1 guest ahead of you' : queue ? `${queue - 1} guests ahead of you` : label;
  return (
    <div ref={box} tabIndex={-1} className="ov" role="dialog" aria-modal="true" aria-label="Your fitting is in progress">
      <p className="ldk"><span className="ink">Final fittings</span></p>
      <div className="ldbar" role="progressbar" aria-label="Fitting progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
      <div className="ldrow">
        <p className="ldstep" role="status">{ahead}</p>
        <span className="ldpct" aria-hidden="true">{pct}%</span>
      </div>
    </div>
  );
}

function Reveal({ result, live, reserved, onKeep, onAnother, onReserve }: { result: Result; live: boolean; reserved: boolean; onKeep: () => void; onAnother: () => void; onReserve: () => void }) {
  const [pose, setPose] = useState<Pose>('front');
  const [fx, setFx] = useState<{ flashes: { l: number; t: number; d: number }[]; foil: { l: number; w: number; s: number; z: number; t: number; d: number }[] } | null>(null);
  const box = useDialog<HTMLDivElement>();
  useEffect(() => {
    if (reduced()) return;
    const t = setTimeout(() => setFx({
      flashes: Array.from({ length: 9 }, (_, i) => ({ l: (i % 2 ? 92 : 8) + Math.random() * 8 - 4, t: 20 + Math.random() * 60, d: i * 0.13 + Math.random() * 0.08 })),
      foil: Array.from({ length: 34 }, () => ({ l: Math.random() * 100, w: 5 + Math.random() * 6, s: Math.random() * 6 - 3, z: Math.random() * 180, t: 2.6 + Math.random() * 1.8, d: 0.2 + Math.random() * 0.9 })),
    }), 1900);
    const u = setTimeout(() => setFx(null), 7200);
    return () => { clearTimeout(t); clearTimeout(u); };
  }, []);
  const { view, look, preset } = result;
  const poseAlt = { front: '', walk: ', walking', turn: ', posing', back: ', back view' }[pose];
  return (
    <div ref={box} tabIndex={-1} className="ov play" role="dialog" aria-modal="true" aria-labelledby="rv-h" onKeyDown={(e) => e.key === 'Escape' && onAnother()}>
      <div className="rvwrap">
        <div className="stage">
          {preset
            ? <img key={pose} className="flipin" src={presetImage(preset, pose)} alt={`AI-generated try-on: our model wearing ${look.name}${poseAlt}`} />
            : <img src={view!.resultUrl!} alt={view!.demo ? `Demo picture: your photo with ${look.name} beside it` : `AI-generated try-on: you wearing ${look.name}`} />}
          <span className="valance" aria-hidden="true" /><span className="cur l" aria-hidden="true"><i /></span><span className="cur r" aria-hidden="true"><i /></span>
        </div>
        <div className="rvside">
          <div className="rvtitle rise">
            <h2 className="rvnum" id="rv-h">Look {pad(look.n)}</h2>
            <p className="rvname">{look.name}{look.price ? `, ${look.price}` : ''}</p>
          </div>
          {preset && <div className="poses rise" role="group" aria-label="Pose">
            {POSES.map((p) => <button type="button" key={p.id} aria-pressed={pose === p.id} onClick={() => setPose(p.id)}>{p.label}</button>)}
            <button type="button" aria-pressed={pose === 'back'} onClick={() => setPose(pose === 'back' ? 'front' : 'back')}>Back</button>
          </div>}
          {view && !view.demo && view.latencyMs != null && <p className="rvtime rise">Clothsy made this in {took(view.latencyMs)}</p>}
          <p className="cap rise">{preset ? `AI-generated try-on, made ahead on our house model.${live ? ' Your own photo gets a live fitting.' : ''}` : view!.demo ? 'Demo mode: no try-on was made, so this shows your photo with the look pinned beside it. Live try-ons also show how long they took.' : 'AI-generated try-on. The real fit may differ.'}</p>
          <div className="acts rise">
            <button type="button" className="btn primary" disabled={reserved} onClick={onReserve}>{reserved ? 'Reserved' : 'Reserve this look'}</button>
            <button type="button" className="btn" onClick={onKeep}>Add to my show</button>
            <button type="button" className="linkbtn" onClick={onAnother}>Try another look</button>
          </div>
        </div>
      </div>
      {fx && <div className="fx go" aria-hidden="true">
        {fx.flashes.map((f, i) => <span key={'f' + i} className="flash" style={{ left: `${f.l}vw`, top: `${f.t}vh`, ['--d' as string]: `${f.d}s` }} />)}
        {fx.foil.map((f, i) => <i key={i} className="foil" style={{ left: `${f.l}vw`, ['--w' as string]: `${f.w}px`, ['--s' as string]: `${f.s}vw`, ['--z' as string]: `${f.z}deg`, ['--t' as string]: `${f.t}s`, ['--d' as string]: `${f.d}s` }} />)}
      </div>}
    </div>
  );
}

function Reserve({ slug, look, tryonId, onDone, onClose }: { slug: string; look: PublicLook; tryonId?: string; onDone: () => void; onClose: () => void }) {
  const [size, setSize] = useState(look.sizes.length === 1 ? look.sizes[0] : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const box = useDialog<HTMLDivElement>();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!size) return setErr('Pick a size.');
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErr('');
    try {
      await api.reserve(slug, { lookId: look.id, size, name: String(f.get('name')), contact: String(f.get('contact')), tryonId });
      setDone(true);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div ref={box} tabIndex={-1} className="ov" role="dialog" aria-modal="true" aria-labelledby="res-h" style={{ zIndex: 25 }} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      {done ? (
        <div className="sheet" style={{ textAlign: 'center', justifyItems: 'center' }}>
          <h2 className="rvnum" id="res-h">Reserved</h2>
          <p>Look {pad(look.n)}, {look.name}, in {size}. The designer will contact you about payment and pickup.</p>
          <button className="btn primary" onClick={onClose} autoFocus>Back to the look</button>
        </div>
      ) : (
        <form className="sheet" onSubmit={submit}>
          <h2 id="res-h" className="sheet-h">Reserve Look {pad(look.n)}</h2>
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
  const box = useDialog<HTMLDivElement>();
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setI((x) => (x + 1) % kept.length), 2800);
    return () => clearInterval(t);
  }, [playing, kept.length]);
  const k = kept[i];
  const go = (d: number) => setI((x) => (x + d + kept.length) % kept.length);
  return (
    <div ref={box} tabIndex={-1} className="ov" role="dialog" aria-modal="true" aria-label="Your mini fashion show"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') onClose(); }}>
      <div className="rwwrap">
        <div className="rwslide" key={k.tryonId + i}><img src={k.walkUrl || k.resultUrl} alt={`${k.demo ? DEMO_CAPTION : AI_CAPTION}, ${k.name}`} /></div>
        <div className="rwside">
          <p className="rwnum">Look {pad(k.n)}</p>
          <p className="rwname">{k.name}</p>
          <p className="cap">{k.demo ? DEMO_CAPTION : AI_CAPTION}</p>
          <div className="dots" role="img" aria-label={`${i + 1} of ${kept.length}`}>{kept.map((x, j) => <span key={x.tryonId} className={j === i ? 'on' : ''} />)}</div>
          <div className="rwctl">
            <button aria-label="Previous look" onClick={() => go(-1)}>‹</button>
            <button className="pp" onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
            <button aria-label="Next look" onClick={() => go(1)}>›</button>
            <button onClick={onClose}>Close show</button>
          </div>
        </div>
      </div>
    </div>
  );
}

const COACH = [
  { card: 0, text: 'Start with a model. Upload your own photo, or pick one of our AI models.' },
  { card: 1, text: 'Then pick a look. Each card slides on once you choose. Swipe right to go back.' },
  { card: 2, text: 'Press Wear it. The curtain opens on the result.' },
  { card: -1, text: 'Keep the looks you love, then walk your own show.' },
];
const WORDS = ['One', 'Two', 'Three', 'Four'];

function Walkthrough({ at, cards, onNext, onEnd }: { at: number | 'welcome'; cards: (HTMLElement | null)[]; onNext: (i: number) => void; onEnd: () => void }) {
  const [spot, setSpot] = useState<{ hole: { l: number; t: number; w: number; h: number }; tip: { l: number; t: number; w: number } } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  // Lock the page behind the walkthrough, so scrolling can't move the highlight away.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('coaching');
    const el = root.current;
    const stop = (e: Event) => e.preventDefault();
    el?.addEventListener('touchmove', stop, { passive: false });
    el?.addEventListener('wheel', stop, { passive: false });
    return () => {
      html.classList.remove('coaching');
      el?.removeEventListener('touchmove', stop);
      el?.removeEventListener('wheel', stop);
    };
  }, []);

  useEffect(() => {
    if (at === 'welcome') { setSpot(null); next.current?.focus(); return; }
    const step = COACH[at];
    const place = () => {
      const el = (step.card >= 0 ? cards[0]?.parentElement : document.querySelector('.myshow')) as HTMLElement | null | undefined;
      if (!el) return;
      let r = el.getBoundingClientRect();
      // Bring the target into view at once, then measure again. A smooth scroll measured too early
      // was what hid the fourth step below the screen.
      if (r.top < 8 || r.bottom > innerHeight - 8) {
        scrollTo({ top: Math.max(0, scrollY + r.top - Math.max(16, (innerHeight - r.height) / 2)), behavior: 'instant' as ScrollBehavior });
        r = el.getBoundingClientRect();
      }
      const m = 8, pad = 8;
      const t = Math.max(m, r.top - pad), b = Math.min(innerHeight - m, r.bottom + pad);
      const l = Math.max(m, r.left - pad), rt = Math.min(innerWidth - m, r.right + pad);
      const w = Math.min(320, innerWidth - 32), th = tipRef.current?.offsetHeight || 180;
      let tl: number, tt: number;
      if (innerWidth >= 960 && l > w + 40) {
        tl = l - w - 28;
        tt = Math.min(Math.max(16, t + 24), innerHeight - th - 16);
      } else {
        tl = Math.min(Math.max(16, l), innerWidth - w - 16);
        tt = b + 16 + th < innerHeight - 8 ? b + 16 : t - 16 - th > 8 ? t - 16 - th : innerHeight - th - 16;
      }
      setSpot({ hole: { l, t, w: rt - l, h: b - t }, tip: { l: tl, t: tt, w } });
    };
    place();
    const t = setTimeout(place, 120);
    addEventListener('resize', place);
    next.current?.focus();
    return () => { clearTimeout(t); removeEventListener('resize', place); };
  }, [at, cards]);

  return (
    <div ref={root} className="coach" role="dialog" aria-modal="true" aria-labelledby={at === 'welcome' ? 'wel-t' : 'coach-t'} onKeyDown={(e) => e.key === 'Escape' && onEnd()}>
      {at === 'welcome' ? (
        <div className="welcome">
          <div className="wel">
            <h2 id="wel-t">Welcome to <span className="script">Front Row</span></h2>
            <p>See a designer's runway looks on you. Add a photo, pick a look, and watch the curtain open.</p>
            <div className="row">
              <button ref={next} type="button" className="btn primary" onClick={() => onNext(0)}>Start the walkthrough</button>
              <button type="button" className="btn" onClick={onEnd}>Skip</button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {spot && <div className="hole" style={{ left: spot.hole.l, top: spot.hole.t, width: spot.hole.w, height: spot.hole.h }} />}
          <div ref={tipRef} className="tip" style={spot ? { left: spot.tip.l, top: spot.tip.t, width: spot.tip.w } : { visibility: 'hidden' }}>
            <p className="tipn">{WORDS[at]} of four</p>
            <p className="tipt" id="coach-t">{COACH[at].text}</p>
            <div className="row">
              <button ref={next} type="button" className="btn primary" onClick={() => (at < COACH.length - 1 ? onNext(at + 1) : onEnd())}>{at < COACH.length - 1 ? 'Next' : 'Begin'}</button>
              <button type="button" className="btn" onClick={onEnd}>Skip</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
