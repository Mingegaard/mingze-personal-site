import React, { useState } from 'react';
import { asset, Heading, ViewSwitch } from './Elements.jsx';
import { description, Lightbox } from './Lightbox.jsx';
import photos from './snaps.json';

// A spread begins at a named photo. Keep the DOM and lightbox in the same
// order regardless of which photos span multiple rows.
const spreads = [];
photos.forEach((photo, index) => {
  if (photo.spread || index === 0) spreads.push({name: photo.spread, start: index, items: []});
  spreads.at(-1).items.push(photo);
});

function previewSizes(gallery, index, portrait) {
  if (gallery && index === 0) return '(max-width: 880px) 48vw, min(66vw, 780px)';
  if (!gallery || portrait || index === 2) return 'auto, (max-width: 880px) 44vw, min(27vw, 300px)';
  return 'auto, (max-width: 590px) 90vw, min(48vw, 560px)';
}

export function Snaps({locale, labels, closeLabel}) {
  const [view, setView] = useState('gallery');
  const [open, setOpen] = useState(null);
  const gallery = view === 'gallery';
  return <>
    <Heading title={labels.snaps} count={photos.length}>
      <ViewSwitch options={[['gallery',labels.full],['compact',labels.compact]]} value={view} change={setView}/>
    </Heading>
    <div className="snap-sheet" data-view={view}>
      {spreads.map(({name, start, items}) => <div className="snap-spread" data-spread={name} key={start}>
        {items.map((photo, offset) => {
          const index = start + offset;
          const portrait = photo.height > photo.width;
          return <button className="folio-frame" type="button" data-portrait={portrait || undefined}
            onClick={() => setOpen(index)} key={photo.src}>
            <img src={asset(photo.thumb)} width={photo.width} height={photo.height}
              srcSet={asset(photo.thumb) + ' ' + Math.round(photo.width / 2) + 'w, ' + asset(photo.src) + ' ' + photo.width + 'w'}
              sizes={previewSizes(gallery, index, portrait)}
              loading={index < 3 ? 'eager' : 'lazy'} alt={description(photo, locale)}/>
          </button>;
        })}
      </div>)}
    </div>
    {open !== null && <Lightbox photos={photos} start={open} dismiss={() => setOpen(null)} {...{locale, labels, closeLabel}}/>}
  </>;
}
