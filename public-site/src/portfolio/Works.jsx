import React, { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { PortfolioIcon } from './Icon.jsx';
import { Cover, Heading, number, ViewSwitch } from './Elements.jsx';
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

export function Works({locale, labels, pane, closeLabel}) {
  const [detail, setDetail] = useState(currentWork);
  const [waiting, transition] = useTransition();
  const [category, setCategory] = useState('');
  const [selected, select] = useState(works[0]);
  const [view, setView] = useState('index');
  const [narrow, setNarrow] = useState(() => document.getElementById('site-content').clientWidth < 775);
  const last = useRef(null);
  const filtered = works.filter(work => !category || work.tags.includes(category));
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
      ? <div className="work-grid" onFocus={loadDetails} onPointerDown={loadDetails}>
        {filtered.map((work, index) => <a href={workUrl(work)} key={work.id} className="work-card">
          <div className="work-card-title"><h2>{work.title}</h2><PortfolioIcon name="arrow" size={20}/></div>
          <div className="folio-meta">{work.tags.join(' / ')}</div>
          <div className="folio-frame"><Cover work={work} lazy={index >= 3}/></div>
        </a>)}
      </div>
      : <ProjectIndex {...{filtered, active, select, labels, locale}}/>}
  </>;
}
