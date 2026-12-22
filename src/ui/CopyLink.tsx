import { useEffect, useRef, useState } from 'react';

/** A link with a button that copies it. Where the browser blocks copying, the link is left selected instead. */
export function CopyLink({ url, what }: { url: string; what: string }) {
  const text = useRef<HTMLElement>(null);
  const [state, setState] = useState<'idle' | 'copied' | 'selected'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const t = setTimeout(() => setState('idle'), state === 'copied' ? 2500 : 6000);
    return () => clearTimeout(t);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      const sel = getSelection();
      if (sel && text.current) sel.selectAllChildren(text.current);
      setState('selected');
    }
  }

  return (
    <>
      <div className="copylink">
        <code ref={text}>{url}</code>
        <button type="button" className="btn" onClick={copy} aria-label={`Copy the ${what}`}>{state === 'copied' ? 'Copied' : 'Copy'}</button>
      </div>
      <span className={state === 'selected' ? 'small' : 'vh'} role="status">{state === 'copied' ? 'Link copied' : state === 'selected' ? 'The link is selected, so you can copy it now.' : ''}</span>
    </>
  );
}
