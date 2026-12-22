import { useCallback, useEffect, useState } from 'react';
import type { PublicShow } from '../../shared/types';
import { api, ApiError } from '../api';

/** Loads a show, and tells "no such show" apart from "could not load it just now". */
export function useShow(slug: string) {
  const [show, setShow] = useState<PublicShow | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState('');
  const load = useCallback(async () => {
    setFailed('');
    try {
      setShow(await api.show(slug));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setMissing(true);
      else setFailed((e as Error).message);
    }
  }, [slug]);
  useEffect(() => { load(); }, [load]);
  return { show, missing, failed, load };
}
