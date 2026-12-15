import React, { useLayoutEffect, useRef } from 'react';
import { Works } from './Works.jsx';
import { Publications } from './Publications.jsx';
import { Snaps } from './Snaps.jsx';
import './portfolio.css';

const pages = {works: Works, publications: Publications, snaps: Snaps};

export default function Portfolio({page, entrance, ...props}) {
  const pane = useRef(null);
  const Page = pages[page];

  // Hold the existing ASCII curtain only for the first visible picture. Lazy
  // gallery images and a stalled network must never block navigation.
  useLayoutEffect(() => {
    let active = true;
    function ready() {
      if (!active) return;
      active = false;
      entrance?.ready();
      document.getElementById('site-intro')?.setAttribute('data-ready', '');
    }
    const limit = setTimeout(ready, 1600);
    const cover = pane.current.querySelector('img');
    if (cover) cover.decode().then(ready, ready);
    else ready();
    return () => { active = false; clearTimeout(limit); };
  }, [entrance]);

  return <section className={'portfolio portfolio-' + page} tabIndex={0} aria-label={props.labels[page]} ref={pane}>
    <div className="wrap folio-wrap"><Page {...props} pane={pane}/></div>
  </section>;
}
