import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { asset, Cover, External, number } from './Elements.jsx';
import { PortfolioIcon } from './Icon.jsx';
import { Lightbox } from './Lightbox.jsx';
import papers from './publications.json';

// Keep the case studies in the detail chunk, out of the chat and index bundles.
const cases = import.meta.glob('./cases/*.json', {eager: true, import: 'default'});
const timecode = seconds => number(Math.floor(seconds / 60)) + ':' + number(seconds % 60);

function photoSources(photo) {
  if (!photo.previews) return undefined;
  const previews = photo.previews.map(width =>
    asset(photo.src.replace('works/', 'works/previews/' + width + '-')) + ' ' + width + 'w');
  return [...previews, asset(photo.src) + ' ' + photo.width + 'w'].join(', ');
}

function MediaDialog({work, title, source, labels, closeLabel, dismiss}) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const [width, height] = work.videoSize ?? [16, 9];
  return <dialog ref={dialog} className="case-player" style={{'--player-ratio': width / height}} aria-label={title} onCancel={dismiss}
    onClick={event => { if (event.target === dialog.current) dismiss(); }}>
    <div className="player-bar">
      <span>{title}</span>
      {source.youtube && <a href={work.video} target="_blank" rel="noopener noreferrer">
        YouTube <PortfolioIcon name="outbound" size={14}/>
      </a>}
      <button type="button" aria-label={closeLabel} onClick={dismiss}><PortfolioIcon name="close" size={22}/></button>
    </div>
    {source.youtube
      ? <iframe title={title + ' · ' + labels.watch} allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
          src={'https://www.youtube-nocookie.com/embed/' + source.youtube + '?autoplay=1'}/>
      : <video controls autoPlay playsInline src={source.src} aria-label={title}/>}
  </dialog>;
}

function PaperReader({paper}) {
  const [open, setOpen] = useState(false);
  return <details className="case-paper" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>PDF · {paper.venue} {paper.year}</summary>
    {open && <iframe title={paper.title} src={paper.pdfUrl}/>}
    <a className="folio-link" href={paper.pdfUrl} target="_blank" rel="noreferrer">
      PDF <PortfolioIcon name="outbound"/>
    </a>
  </details>;
}

function Programme({cues, read, labels, watch}) {
  return <ol className="case-program">
    {cues.map((cue, index) => <li key={cue.start}>
      <button type="button" className="case-cue" onClick={() => watch(cue.start)}>
        <span className="cue-number" aria-hidden="true">{number(index + 1)}</span>
        <span className="cue-title">{read(cue,'title')}</span>
        <span className="cue-time">
          <PortfolioIcon name="play" size={15}/>
          <span className="case-cue-label">{labels.watch}</span>
          {timecode(cue.start)}
        </span>
        <span className="cue-story">{read(cue,'text')}</span>
      </button>
    </li>)}
  </ol>;
}

function Contents({sections, labels, read, pane}) {
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const root = pane.current;
    const headings = [...root.querySelectorAll('.case-section h2')];
    const observe = () => {
      const y = root.getBoundingClientRect().top + root.clientHeight * .28;
      const end = root.scrollHeight - root.clientHeight - root.scrollTop < 2;
      setCurrent(end ? headings.length - 1 : Math.max(0, headings.findLastIndex(el => el.getBoundingClientRect().top <= y)));
    };
    observe();
    root.addEventListener('scroll', observe, {passive: true});
    return () => root.removeEventListener('scroll', observe);
  }, [pane]);
  function jump(index) {
    const target = pane.current.querySelectorAll('.case-section h2')[index];
    target.focus({preventScroll: true});
    target.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start'});
  }
  return <nav className="case-contents" aria-label={labels.contents}>
    <span>{labels.contents}</span>
    {sections.map((section, index) => <button type="button" key={index} onClick={() => jump(index)}
      aria-current={index === current ? 'location' : undefined}>
      <span>{number(index + 1)}</span>{read(section, 'title')}
    </button>)}
    <select aria-label={labels.contents} value={current} onChange={event => jump(Number(event.target.value))}>
      {sections.map((section, index) => <option key={index} value={index}>
        {number(index + 1)} · {read(section, 'title')}
      </option>)}
    </select>
  </nav>;
}

export default function WorkDetail({work, next, labels, locale, pane, closeLabel}) {
  const [selected, select] = useState(null);
  const [player, play] = useState(null);
  const study = cases['./cases/' + work.id + '.json'];
  const {sections, facts} = study;
  const read = (item, key) => locale === 'zh' && item[key + 'Zh'] || item[key];
  const title = read(work, 'title');
  const images = sections.flatMap(section => section.blocks.flatMap(block => block.images || []));
  const paper = papers.find(item => item.work === work.id);
  function watch(seconds = 0) {
    if (work.video.endsWith('.mp4')) {
      const src = work.video.startsWith('works/') ? asset(work.video) : work.video;
      return play({src: seconds ? src + '#t=' + seconds : src});
    }
    const url = new URL(work.video);
    play({youtube: url.searchParams.get('v') || url.pathname.slice(1)});
  }
  const demo = study.demo && (() => play({src: asset(study.demo)}));
  const cover = <Cover work={work} locale={locale}/>;
  return <article className="work-detail" data-enter="">
    <div className="work-trail">
      <a className="folio-link work-back" href="#works"><PortfolioIcon name="back"/>{labels.works}</a>
      <span className="folio-meta">{[...work.tags, work.year].filter(Boolean).join(' / ')}</span>
    </div>
    <header className="work-lead">
      <div>
        <h1>{title}</h1>
        <p className="work-subtitle">{read(study,'subtitle')}</p>
        <p className="work-summary">{read(study,'intro')}</p>
        {(work.video || paper) && <div className="folio-actions">
          {work.video && <button className="folio-link" type="button" onClick={() => watch()}>
            <PortfolioIcon name="play" size={16}/>{labels.watch}
            {work.duration && <span>· {timecode(work.duration)}</span>}
          </button>}
          {paper && <a className="folio-link" href={'#publications/' + work.id}>
            <PortfolioIcon name="publications" size={16}/>{paper.venue} {paper.year}
          </a>}
        </div>}
      </div>
      {demo || work.video
        ? <button type="button" className="folio-frame case-cover" aria-label={demo ? labels.demo : labels.watch}
            onClick={demo || (() => watch())}>{cover}<span><PortfolioIcon name="play" size={23}/></span></button>
        : <div className="folio-frame">{cover}</div>}
    </header>
    {!!facts.length && <dl className="case-facts">
      {facts.map(fact => <div key={fact.label}><dt>{read(fact,'label')}</dt><dd>{read(fact,'value')}</dd></div>)}
    </dl>}
    <div className="case-body">
      <Contents {...{sections, labels, read, pane}}/>
      <div className="case-chapters">
        {sections.map((section, i) => <section className="case-section" key={i}>
          <h2 tabIndex={-1}>{read(section,'title')}</h2>
          {section.blocks.map((block, j) => <React.Fragment key={j}>
            {block.heading && <h3>{read(block,'heading')}</h3>}
            {block.text && read(block,'text').split(/\n\n+/).map((paragraph,k) => <p key={k}>{paragraph}</p>)}
            {block.cues && <Programme cues={block.cues} {...{read, labels, watch}}/>}
            {!!block.images?.length && <div className="work-media">
              {block.images.map(photo => <button type="button" className="folio-frame" key={photo.src}
                onClick={() => select(images.indexOf(photo))}>
                <img loading="lazy" decoding="async" src={asset(photo.src)} width={photo.width}
                  srcSet={photoSources(photo)} sizes="auto, (max-width: 560px) calc(100vw - 108px), 600px"
                  height={photo.height} alt={read(photo,'alt')}/>
              </button>)}
            </div>}
            {block.paper && paper && <PaperReader paper={paper}/>}
            {block.clip && <video controls playsInline preload="none" className="case-clip"
              aria-label={read(block,'heading') || read(section,'title')}
              poster={asset('works/' + work.id + '-' + block.clip + '.webp')}
              src={asset('works/' + work.id + '-' + block.clip + '.mp4')}/>}
          </React.Fragment>)}
        </section>)}
        {study.references && <aside className="case-references">
          <h2>{read(study,'referencesTitle')}</h2>
          <div className="folio-actions">
            {study.references.map(ref => <External key={ref.href} href={ref.href}>{read(ref,'label')}</External>)}
          </div>
        </aside>}
      </div>
    </div>
    <footer className="case-end">
      <a className="folio-link work-back" href="#works"><PortfolioIcon name="back"/>{labels.works}</a>
      <a href={'#works/' + next.id}><span>{labels.nextProject}</span>{read(next,'title')}<PortfolioIcon name="arrow"/></a>
    </footer>
    {selected !== null && <Lightbox photos={images} start={selected} title={title} dismiss={() => select(null)}
      {...{locale, labels, closeLabel}}/>}
    {player && <MediaDialog source={player} dismiss={() => play(null)} {...{work, title, labels, closeLabel}}/>}
  </article>;
}
