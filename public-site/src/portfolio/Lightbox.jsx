import React, { useLayoutEffect, useRef, useState } from 'react';
import { asset, number } from './Elements.jsx';
import { PortfolioIcon } from './Icon.jsx';

export function description(photo, locale) {
  return locale === 'zh' && photo.altZh ? photo.altZh : photo.alt;
}

export function Lightbox({photos, start, locale, labels, closeLabel, dismiss, title = labels.snaps}) {
  const [index, setIndex] = useState(start);
  const dialog = useRef(null);
  const touch = useRef(null);
  const photo = photos[index];
  const step = delta => setIndex(value => (value + delta + photos.length) % photos.length);
  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog className="snap-lightbox" ref={dialog} aria-label={title} onCancel={dismiss}
    onClick={event => { if (event.target === dialog.current) dismiss(); }}
    onKeyDown={event => {
      if (event.key === 'ArrowRight') step(1);
      if (event.key === 'ArrowLeft') step(-1);
    }}
    onTouchStart={event => { touch.current = event.touches.length === 1 ? event.touches[0] : null; }}
    onTouchEnd={event => {
      if (!touch.current) return;
      const dx = event.changedTouches[0].clientX - touch.current.clientX;
      const dy = event.changedTouches[0].clientY - touch.current.clientY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
      touch.current = null;
    }}>
    <div className="snap-tools">
      <span aria-live="polite">{number(index + 1)} / {number(photos.length)}</span>
      <button type="button" aria-label={closeLabel} onClick={dismiss}><PortfolioIcon name="close" size={24}/></button>
    </div>
    <img key={photo.src} src={asset(photo.src)} alt={description(photo, locale)} width={photo.width} height={photo.height}/>
    <button type="button" className="snap-prev" onClick={() => step(-1)} aria-label={labels.previous}><PortfolioIcon name="previous" size={24}/></button>
    <button type="button" className="snap-next" onClick={() => step(1)} aria-label={labels.next}><PortfolioIcon name="next" size={24}/></button>
  </dialog>;
}
