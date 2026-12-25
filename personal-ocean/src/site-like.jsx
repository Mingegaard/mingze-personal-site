import React, { useEffect, useId, useRef, useState } from 'react';
import './site-like.css';

// Offsets in pixels from the heart. Keep the lower spray above the composer.
const sparks = [
  ['+',-13,-70], ['#',-41,-56], ['.',-26,-38], ['*',-68,-37],
  ['0',-47,-19], ['+',-75,-4], ['/',-51,12], ['*',-64,28],
  ['1',-28,33], ['.',-9,46], ['+',17,39], ['*',43,28],
  [':',60,14], ['0',76,-9], ['+',50,-19], ['/',66,-43],
  ['.',31,-37], ['#',43,-61], ['*',15,-59],
];

function Heart({burst}) {
  return <span className="site-like-heart" aria-hidden="true">
    <svg key={burst} viewBox="0 0 13 11" width="26" height="22" fill="currentColor" shapeRendering="crispEdges">
      <path d="M2 0h3v1h1v1h1V1h1V0h3v1h1v1h1v3h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v-1H5V9H4V8H3V7H2V6H1V5H0V2h1V1h1Z"/>
      <path className="site-like-core" d="M2 2h3v1h1v1h1V3h1V2h3v3h-1v1H9v1H8v1H7v1H6V8H5V7H4V6H3V5H2Z"/>
      <path fill="var(--ocean-paper)" d="M3 2h2v1H4v1H3Z"/>
    </svg>
    {burst > 0 && <span key={'burst'+burst} className="site-like-burst">
      {sparks.map(([char,x,y],i) => <i key={i} style={{'--x':x+'px','--y':y+'px','--delay':(i%4)*18+'ms'}}>{char}</i>)}
      <b>+1</b>
    </span>}
  </span>;
}

export function SiteLike({api,t}) {
  const noteId = useId();
  const [count,setCount] = useState(null);
  const [busy,setBusy] = useState(false);
  const [burst,setBurst] = useState(0);
  const [error,setError] = useState('');
  const pending = useRef(false);
  const read = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    read.current = controller;
    api.likes({signal:controller.signal}).then(result => {
      if (!controller.signal.aborted) setCount(result.count);
    }).catch(() => {
      if (!controller.signal.aborted) setError('unavailable');
    });
    return () => controller.abort();
  },[api]);

  async function like() {
    if (pending.current) return;
    pending.current = true;
    // A late initial read must not overwrite the confirmed count.
    read.current?.abort();
    setBusy(true);
    setError('');
    try {
      const result = await api.like();
      setCount(result.count);
      setBurst(value => value + 1);
    } catch (error) {
      setError(error.status === 429 ? 'likeLimit' : 'likeError');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const total = count?.toLocaleString(t('locale'));
  return <div className="site-like">
    <button type="button" className="site-like-action" onClick={like} aria-describedby={noteId}
      aria-disabled={busy} aria-busy={busy} data-liked={burst > 0 || undefined}>
      <Heart burst={burst}/>
      <span>{t('likeSite')}</span>
      <span className="site-like-count" aria-hidden="true" key={count}>{total ?? '–'}</span>
    </button>
    <span id={noteId} className="site-like-note">{t('likePrivacy')}</span>
    <span role="status" aria-atomic="true" className="guestbook-sr-only">{total && t('likeTotal',{count:total})}</span>
    {error && <span role="alert" className="site-like-error">{t(error)}</span>}
  </div>;
}
