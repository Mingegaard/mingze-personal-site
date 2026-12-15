import React, { useEffect, useRef, useState } from 'react';
import { PortfolioIcon } from './Icon.jsx';
import { asset, External, Heading, number, ViewSwitch } from './Elements.jsx';
import works from './works.json';

const categories = ['AI', 'Hardware', 'SoftEng', 'UX', 'Web'];
const workUrl = work => '#works/' + work.id;
const currentWork = () => works.find(work => workUrl(work) === location.hash);
const summary = (work, locale) => locale === 'zh' ? work.summaryZh : work.summary;

function Cover({work, lazy = false}) {
  const base = asset('works/' + work.id);
  return <img className="work-photo" src={asset(work.cover)} width={work.width} height={work.height}
    srcSet={base + '-480.webp 480w, ' + base + '-800.webp 800w, ' + asset(work.cover) + ' ' + work.width + 'w'}
    sizes="(max-width: 759px) calc(100vw - 108px), (max-width: 1130px) 50vw, min(44vw, 760px)"
    loading={lazy ? 'lazy' : 'eager'} alt={work.coverAlt}/>;
}

function WorkDetail({work, labels, locale}) {
  const chinese = locale === 'zh';
  return <article className="work-detail">
    <a className="folio-link work-back" href="#works"><PortfolioIcon name="back"/>{labels.works}</a>
    <div className="work-lead">
      <div>
        <p className="folio-meta">{work.tags.join(' / ')}</p>
        <h1>{work.title}</h1>
        <p className="work-summary">{summary(work, locale)}</p>
        <div className="folio-actions">
          {work.video && <External href={work.video}>{labels.watch}</External>}
          <External href={work.url}>{labels.original}</External>
        </div>
      </div>
      <div className="folio-frame"><Cover work={work}/></div>
    </div>
    <div className="work-story">
      {(work.timeframe || work.role) && <dl>
        {work.timeframe && <><dt>{labels.timeframe}</dt><dd>{work.timeframe}</dd></>}
        {work.role && <><dt>{labels.role}</dt><dd>{work.role}</dd></>}
      </dl>}
      <div>{work.details.map(part => <div key={part.title}>
        <h2>{chinese ? part.titleZh : part.title}</h2>
        <p>{chinese ? part.textZh : part.text}</p>
      </div>)}</div>
    </div>
    <div className="work-media">
      {work.media.map(image => <img key={image.src} src={asset(image.src)} width={image.width}
        height={image.height} loading="lazy" alt={image.alt}/>)}
    </div>
    <a className="folio-link work-back" href="#works"><PortfolioIcon name="back"/>{labels.works}</a>
  </article>;
}

function ProjectIndex({filtered, active, select, labels, locale}) {
  return <div className="work-split">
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

export function Works({locale, labels, pane}) {
  const [detail, setDetail] = useState(currentWork);
  const [category, setCategory] = useState('');
  const [selected, select] = useState(works[0]);
  const [view, setView] = useState('index');
  const [narrow, setNarrow] = useState(() => document.getElementById('site-content').clientWidth < 850);
  const last = useRef(null);
  const filtered = works.filter(work => !category || work.tags.includes(category));
  const active = filtered.includes(selected) ? selected : filtered[0];

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 850));
    observer.observe(pane.current);
    return () => observer.disconnect();
  }, [pane]);
  useEffect(() => {
    const change = () => {
      if (!location.hash.startsWith('#works')) return;
      const next = currentWork();
      if (next) last.current = {scroll: pane.current.scrollTop, item: next};
      setDetail(next);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [pane]);
  useEffect(() => {
    const root = pane.current;
    if (detail) {
      root.scrollTop = 0;
      if (last.current) root.querySelector('.work-back')?.focus({preventScroll: true});
    } else if (last.current) {
      root.scrollTop = last.current.scroll;
      root.querySelector('a[href="' + workUrl(last.current.item) + '"]')?.focus({preventScroll: true});
      last.current = null;
    }
  }, [detail, pane]);

  if (detail) return <WorkDetail work={detail} labels={labels} locale={locale}/>;
  return <>
    <Heading title={labels.works} count={filtered.length}>
      {!narrow && <ViewSwitch options={[['index',labels.index],['gallery',labels.gallery]]} value={view} change={setView}/>}
    </Heading>
    <div className="work-filters" role="group" aria-label={labels.filter}>
      {['', ...categories].map(key => <button type="button" key={key} aria-pressed={category === key}
        onClick={() => { setCategory(key); select(works.find(work => !key || work.tags.includes(key))); }}>
        {key || labels.all}
      </button>)}
    </div>
    {narrow || view === 'gallery'
      ? <div className="work-grid">
        {filtered.map((work, index) => <a href={workUrl(work)} key={work.id} className="work-card">
          <div className="work-card-title"><h2>{work.title}</h2><PortfolioIcon name="arrow" size={20}/></div>
          <div className="folio-meta">{work.tags.join(' / ')}</div>
          <div className="folio-frame"><Cover work={work} lazy={index >= 3}/></div>
        </a>)}
      </div>
      : <ProjectIndex {...{filtered, active, select, labels, locale}}/>}
  </>;
}
