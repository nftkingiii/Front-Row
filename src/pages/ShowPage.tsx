import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PublicShow } from '../../shared/types';
import { api, ApiError } from '../api';
import { Chrome, usePageTitle } from '../ui/Chrome';
import { NotFound } from './NotFound';

export function ShowPage() {
  const { slug = '' } = useParams();
  const [show, setShow] = useState<PublicShow | null>(null);
  const [missing, setMissing] = useState(false);
  usePageTitle(show?.title || '');
  useEffect(() => {
    api.show(slug).then(setShow).catch((e) => e instanceof ApiError && e.status === 404 && setMissing(true));
  }, [slug]);
  if (missing) return <NotFound what="show" />;
  return (
    <Chrome>
      <h1 className="display">{show?.title || '…'}</h1>
      <p className="lede">{show ? `${show.designerName}. Pick a look to see yourself in it.` : ''}</p>
      {show && !show.looks.length && <p className="empty">The looks for this show are not up yet.</p>}
      <ul className="lookbook">
        {show?.looks.map((l) => (
          <li key={l.id}>
            <Link to={`/s/${slug}/look/${l.id}`}>
              <img src={l.imageUrl} alt={l.name} loading="lazy" />
              <span className="lookmeta"><span className="lookno">Look {String(l.n).padStart(2, '0')}</span>{l.price && <span className="small muted">{l.price}</span>}</span>
              <span>{l.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Chrome>
  );
}
