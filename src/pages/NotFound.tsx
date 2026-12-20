import { Link } from 'react-router-dom';
import { Chrome, usePageTitle } from '../ui/Chrome';

export function NotFound({ what = 'page' }: { what?: string }) {
  usePageTitle('Not found');
  return (
    <Chrome>
      <h1 className="display">Not on the list</h1>
      <p className="lede">This {what} does not exist, or its link was copied wrong.</p>
      <p><Link to="/">Go to the start</Link></p>
    </Chrome>
  );
}
