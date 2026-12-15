import React, { useState } from 'react';
import { asset, Heading, ViewSwitch } from './Elements.jsx';
import { description, Lightbox } from './Lightbox.jsx';
import photos from './snaps.json';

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
    {open !== null && <Lightbox photos={photos} start={open} dismiss={() => setOpen(null)} {...{locale, labels, closeLabel}}/>}
  </>;
}
