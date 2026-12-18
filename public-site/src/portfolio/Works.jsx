import React, { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { PortfolioIcon } from './Icon.jsx';
import { Cover, Heading, number, ViewSwitch } from './Elements.jsx';
import { drawAsciiCover } from './ascii-cover.js';
import works from './works.json';

const categories = ['AI', 'Hardware', 'SoftEng', 'UX', 'Web'];
const workUrl = work => '#works/' + work.id;
const currentWork = () => works.find(work => workUrl(work) === location.hash);
const summary = (work, locale) => locale === 'zh' ? work.summaryZh : work.summary;

const loadDetails = () => import('./WorkDetail.jsx').catch(() => ({
  default: ({labels}) => <button className="site-retry" onClick={() => location.reload()}>{labels.retry}</button>
}));
const WorkDetail = React.lazy(loadDetails);

function ProjectIndex({filtered, active, select, labels, locale}) {
  return <div className="work-split" onPointerEnter={loadDetails} onFocus={loadDetails}>
    <ol className="work-rows">
      {filtered.map(work => <li key={work.id}>
        <a href={workUrl(work)} className="work-row" data-active={work === active}
          onPointerEnter={event => { if (event.pointerType === 'mouse') select(work); }}
          onFocus={() => select(work)}>
          <span className="folio-meta">{number(works.indexOf(work) + 1)}</span>
          <span>{work.title}</span>
          <PortfolioIcon name="arrow" size={21}/>
        </a>
      </li>)}
    </ol>
    <div className="work-preview">
      <a className="folio-frame" href={workUrl(active)} aria-label={active.title} tabIndex={-1}>
        {filtered.map(work => <span key={work.id} data-shown={work === active} aria-hidden={active !== work}>
          <Cover work={work}/>
        </span>)}
      </a>
      <div className="work-excerpt" key={active.id}>
        <div className="folio-meta">{[...active.tags, active.year].filter(Boolean).join(' / ')}</div>
        <p>{summary(active, locale)}</p>
        <a className="folio-link" href={workUrl(active)}>{labels.viewProject}<PortfolioIcon name="arrow"/></a>
      </div>
    </div>
  </div>;
}

// Keep the floating description inside the scrolling pane near either edge.
function followPointer(event) {
  if (event.pointerType === 'touch') return;
  const card = event.currentTarget;
  card.parentElement.removeAttribute('data-keyboard');
  const note = card.querySelector('.work-note');
  const bounds = card.closest('.portfolio').getBoundingClientRect();
  const origin = card.getBoundingClientRect();
  const x = Math.max(bounds.left + 12, Math.min(bounds.right - note.offsetWidth - 12, event.clientX + 18));
  const y = event.clientY + note.offsetHeight + 30 <= bounds.bottom
    ? event.clientY + 18 : Math.max(bounds.top + 12, event.clientY - note.offsetHeight - 18);
  note.style.setProperty('--note-position', Math.round(x - origin.left) + 'px ' + Math.round(y - origin.top) + 'px');
}

function GalleryCover({work, lazy}) {
  const canvas = useRef(null);
  const [mode, setMode] = useState('loading');
  function renderCover(event) {
    try {
      setMode(drawAsciiCover(event.currentTarget, canvas.current) ? 'ascii' : 'photo');
    } catch {
      // A browser that blocks canvas readback can still show the original.
      setMode('photo');
    }
  }
  return <div className="work-art" data-mode={mode}>
    <Cover work={work} lazy={lazy} onLoad={renderCover}
      sizes="(max-width: 759px) calc(100vw - 108px), (max-width: 900px) 85vw, min(46vw, 680px)"/>
    <canvas ref={canvas} aria-hidden="true"/>
  </div>;
}

function ProjectGallery({filtered, locale, pane}) {
  const grid = useRef(null);

  // Touch screens preview the cover passing through the middle of the
  // viewport. A tap still opens the project immediately.
  useEffect(() => {
    const touch = matchMedia('(hover: none)');
    const root = pane.current;
    const covers = Array.from(grid.current.querySelectorAll('.work-art'));
    let active;
    function update() {
      let next;
      if (touch.matches) {
        // The first and last covers may never cross the viewport's middle.
        const remaining = root.scrollHeight - root.clientHeight - root.scrollTop;
        if (root.scrollTop < 24) next = covers[0];
        else if (remaining < 24) next = covers.at(-1);
        else {
          const middle = root.getBoundingClientRect().top + root.clientHeight / 2;
          let nearest = Infinity;
          for (const cover of covers) {
            const rect = cover.getBoundingClientRect();
            const distance = Math.abs(rect.top + rect.height / 2 - middle);
            if (distance < nearest) {
              nearest = distance;
              next = cover;
            }
          }
        }
      }
      if (active === next) return;
      active?.removeAttribute('data-centered');
      next?.setAttribute('data-centered', '');
      active = next;
    }
    update();
    touch.addEventListener('change', update);
    root.addEventListener('scroll', update, {passive: true});
    window.addEventListener('resize', update);
    return () => {
      active?.removeAttribute('data-centered');
      touch.removeEventListener('change', update);
      root.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [filtered, pane]);

  return <div ref={grid} className="work-grid" onPointerDown={loadDetails} onFocus={event => {
    event.currentTarget.toggleAttribute('data-keyboard', event.target.matches(':focus-visible'));
    loadDetails();
  }}>
    {filtered.map((work, index) => <a href={workUrl(work)} key={work.id} className="work-card"
      onPointerEnter={followPointer} onPointerMove={followPointer}
      aria-labelledby={'title-' + work.id} aria-describedby={'note-' + work.id}>
      <GalleryCover work={work} lazy={index >= 2}/>
      <div className="work-card-title">
        <span className="folio-meta" aria-hidden="true">{number(works.indexOf(work) + 1)}</span>
        <h2 id={'title-' + work.id}>{work.title}</h2>
        <PortfolioIcon name="arrow" size={20}/>
      </div>
      <div className="work-note" id={'note-' + work.id}>
        <div className="work-note-line">
          <span>{work.tags.join(' / ')}</span>
          {work.year && <time>{work.year}</time>}
        </div>
        <p>{summary(work, locale)}</p>
      </div>
    </a>)}
  </div>;
}

export function Works({locale, labels, pane, closeLabel}) {
  const [detail, setDetail] = useState(currentWork);
  const [waiting, transition] = useTransition();
  const [category, setCategory] = useState('');
  const [selected, select] = useState(works[0]);
  const [view, setView] = useState('gallery');
  const [narrow, setNarrow] = useState(() => document.getElementById('site-content').clientWidth < 775);
  const last = useRef(null);
  const filtered = React.useMemo(() => works.filter(work => !category || work.tags.includes(category)), [category]);
  const active = filtered.includes(selected) ? selected : filtered[0];

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 775));
    observer.observe(pane.current);
    return () => observer.disconnect();
  }, [pane]);
  useEffect(() => {
    const change = () => {
      if (!location.hash.startsWith('#works')) return;
      const next = currentWork();
      if (next && !detail) last.current = {scroll: pane.current.scrollTop, item: next};
      transition(() => setDetail(next));
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [pane, detail, transition]);
  useLayoutEffect(() => {
    const root = pane.current;
    if (!root) return;
    root.scrollTop = detail ? 0 : last.current?.scroll ?? 0;
    if (!last.current) return;
    const selector = detail ? '.work-back' : 'a[href="' + workUrl(last.current.item) + '"]';
    root.querySelector(selector)?.focus({preventScroll: true});
    if (!detail) last.current = null;
  }, [detail, pane]);

  if (detail) {
    const next = works[(works.indexOf(detail) + 1) % works.length];
    return <WorkDetail key={detail.id} work={detail} next={next} {...{labels, locale, pane, closeLabel}}/>;
  }
  return <>
    <Heading title={labels.works} count={filtered.length}>
      {waiting && <span className="work-pending" role="progressbar" aria-label={labels.viewProject}/>}
      {!narrow && <ViewSwitch options={[['index',labels.index],['gallery',labels.gallery]]} value={view} change={setView}/>}
    </Heading>
    <div className="work-filters" role="group" aria-label={labels.filter}>
      {['', ...categories].map(key => <button type="button" key={key} aria-pressed={category === key}
        onClick={() => { setCategory(key); select(works.find(work => !key || work.tags.includes(key))); }}>
        {key || labels.all}
      </button>)}
    </div>
    {narrow || view === 'gallery'
      ? <ProjectGallery filtered={filtered} locale={locale} pane={pane}/>
      : <ProjectIndex {...{filtered, active, select, labels, locale}}/>}
  </>;
}
