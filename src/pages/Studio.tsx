import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PublicShow } from '../../shared/types';
import { api, ApiError, designerToken } from '../api';
import { Chrome, usePageTitle } from '../ui/Chrome';
import { NotFound } from './NotFound';

const SAMPLE_LOOKS = [
  { id: 'wrap', name: 'Woven wrap dress', price: '₦85,000' },
  { id: 'tailor', name: 'Sculpted blazer, wide trousers', price: '₦120,000' },
  { id: 'fringe', name: 'Fringe column gown', price: '₦150,000' },
  { id: 'print', name: 'Printed crop top and maxi skirt', price: '₦70,000' },
  { id: 'adire', name: 'Adire camp shirt, linen trousers', price: '₦55,000' },
  { id: 'kaftan', name: 'Emerald senator kaftan', price: '₦95,000' },
  { id: 'suit', name: 'Double-breasted brown suit', price: '₦180,000' },
];

export function Studio() {
  const { slug = '' } = useParams();
  const token = designerToken(slug);
  const [show, setShow] = useState<PublicShow | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState('');
  usePageTitle(show ? `${show.title} studio` : 'Studio');

  const load = () => api.show(slug).then(setShow).catch((e) => e instanceof ApiError && e.status === 404 && setMissing(true));
  useEffect(() => { load(); }, [slug]);
  if (missing) return <NotFound what="show" />;

  const guestUrl = `${location.origin}/s/${slug}`;
  const secretUrl = `${location.origin}/d/${slug}#token=${token}`;

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setErr('');
    try {
      await api.addLook(slug, token, new FormData(form));
      form.reset();
      setPreview('');
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addSamples() {
    setBusy(true);
    setErr('');
    try {
      for (const l of SAMPLE_LOOKS) {
        const blob = await (await fetch(`/samples/garment-${l.id}.jpg`)).blob();
        const fd = new FormData();
        fd.append('image', new File([blob], `${l.id}.jpg`, { type: 'image/jpeg' }));
        fd.append('name', l.name);
        fd.append('sizes', 'S, M, L');
        fd.append('price', l.price);
        fd.append('preset', l.id);
        await api.addLook(slug, token, fd);
      }
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string, name: string) {
    if (!confirm(`Remove “${name}” from the show?`)) return;
    await api.removeLook(slug, token, id).catch((e) => setErr(e.message));
    load();
  }

  return (
    <Chrome nav={<><Link to={`/s/${slug}`}>Guest view</Link><Link to={`/d/${slug}/board`}>Demand board</Link></>}>
      <h1 className="display">{show?.title || '…'}</h1>
      <p className="lede">{show?.designerName}. Add each look as it will walk, then print the QR cards.</p>
      {!token && <p className="err" role="alert">This browser does not have your designer link, so you can look but not change anything.</p>}
      <div className="studio">
        <div className="panel noprint">
          <form onSubmit={add} style={{ display: 'grid', gap: 14 }}>
            <h2>Add a look</h2>
            <label className="btn file">
              {preview ? 'Change photo' : 'Choose the look photo'}
              <input type="file" name="image" accept="image/*" required onChange={(e) => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : ''); }} />
            </label>
            {preview && <img src={preview} alt="The look photo you chose" style={{ width: 140, aspectRatio: '3/4', objectFit: 'cover' }} />}
            <p className="hint">A clear photo of the garment on a model or a hanger, front on, in good light. Use photos you own the rights to.</p>
            <label className="field"><span>Name</span><input name="name" required maxLength={80} placeholder="Woven wrap dress" /></label>
            <div className="row">
              <label className="field"><span>Sizes</span><input name="sizes" defaultValue="S, M, L" maxLength={120} /></label>
              <label className="field"><span>Price (optional)</span><input name="price" maxLength={24} placeholder="₦85,000" /></label>
            </div>
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn primary" disabled={busy || !token}>{busy ? 'Adding…' : 'Add to the show'}</button>
            {show && show.looks.length === 0 && <button type="button" className="btn" disabled={busy || !token} onClick={addSamples}>Try it with seven sample looks</button>}
          </form>
          <div className="secret">
            <span className="small">Guest link, for screens and posts</span>
            <code>{guestUrl}</code>
            <span className="small">Your private designer link. Save it somewhere safe.</span>
            <code>{secretUrl}</code>
          </div>
        </div>
        <section>
          <div className="row noprint" style={{ justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
            <h2 style={{ margin: 0, fontSize: 30, flex: '1 1 auto' }}>The running order</h2>
            <button className="btn" style={{ flex: '0 0 auto' }} onClick={() => print()} disabled={!show?.looks.length}>Print QR cards</button>
          </div>
          {show && !show.looks.length && <p className="empty">No looks yet. The first one you add becomes Look 01.</p>}
          <ul className="looklist">
            {show?.looks.map((l) => (
              <li key={l.id}>
                <div className="imgs">
                  <img src={l.imageUrl} alt={l.name} />
                  <div className="qr"><img src={`/api/shows/${slug}/looks/${l.id}/qr.svg`} alt={`QR code for ${l.name}`} /></div>
                </div>
                <div className="lookmeta"><span className="lookno">Look {String(l.n).padStart(2, '0')}</span><span className="small muted">{l.sizes.join(' · ')}</span></div>
                <span>{l.name}{l.price ? `, ${l.price}` : ''}</span>
                <button className="linkbtn noprint" onClick={() => remove(l.id, l.name)} disabled={!token}>Remove</button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Chrome>
  );
}
