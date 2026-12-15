import React, { useLayoutEffect, useRef, useState } from 'react';
import { asset, Heading, number, ViewSwitch } from './Elements.jsx';
import { PortfolioIcon } from './Icon.jsx';
import photos from './snaps.json';

function description(photo, locale) {
  return locale === 'zh' ? photo.altZh : photo.alt;
}

function Lightbox({start, locale, labels, closeLabel, dismiss}) {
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
  return <dialog className="snap-lightbox" ref={dialog} aria-label={labels.snaps} onCancel={dismiss}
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

// Preserve the order of the old photo essay, with each run of portraits
// sharing a baseline and the first landscape opening onto the two beside it.
const spreads = [[0,3], [3,6], [6,8], [8,14], [14,18], [18,21], [21,23]];

export function Snaps({locale, labels, closeLabel}) {
  const [view, setView] = useState('gallery');
  const [open, setOpen] = useState(null);
  return <>
    <Heading title={labels.snaps} count={photos.length}>
      <ViewSwitch options={[['gallery',labels.full],['compact',labels.compact]]} value={view} change={setView}/>
    </Heading>
    <div className="snap-sheet" data-view={view}>
      {spreads.map(([from, to]) => <div className="snap-spread" data-count={to - from} key={from}>
        {photos.slice(from, to).map((photo, offset) => {
          const index = from + offset;
          const large = view === 'gallery' && index === 0;
          return <button className="folio-frame" type="button" onClick={() => setOpen(index)} key={photo.src}>
            <img src={asset(large ? photo.src : photo.thumb)} width={photo.width} height={photo.height}
              loading={index < 3 ? 'eager' : 'lazy'} alt={description(photo, locale)}/>
          </button>;
        })}
      </div>)}
    </div>
    {open !== null && <Lightbox start={open} dismiss={() => setOpen(null)} {...{locale, labels, closeLabel}}/>}
  </>;
}
