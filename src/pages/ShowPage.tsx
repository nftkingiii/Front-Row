import { Link, useParams } from 'react-router-dom';
import { designerToken } from '../api';
import { Chrome, usePageTitle } from '../ui/Chrome';
import { LoadError } from '../ui/LoadError';
import { useShow } from '../ui/useShow';
import { NotFound } from './NotFound';

export function ShowPage() {
  const { slug = '' } = useParams();
  const { show, missing, failed, load } = useShow(slug);
  usePageTitle(show?.title || '');
  if (missing) return <NotFound what="show" />;
  return (
    <Chrome nav={designerToken(slug) && <Link to={`/d/${slug}/board`}>Demand board</Link>}>
      <h1 className="display">{show?.title || '\u00a0'}</h1>
      <p className="lede">{show ? `${show.designerName}. Pick a look to see yourself in it.` : ''}</p>
      {failed && <LoadError message={failed} onRetry={load} />}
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
