import React, { useEffect, useState } from 'react';
import { External, Heading } from './Elements.jsx';
import { PortfolioIcon } from './Icon.jsx';
import papers from './publications.json';

const scholar = 'https://scholar.google.com/citations?user=p05ZFekAAAAJ';
const snapshot = '2026-12-15';
const coFirstLabel = {
  en: 'Co-first authors', zh: '共同第一作者', ja: '共同筆頭著者', fr: 'Co-premiers auteurs',
  de: 'Geteilte Erstautorenschaft', es: 'Coautores principales', pt: 'Coautores principais',
  ru: 'Совместное первое авторство'
};
const advisorLabel = {
  en: 'Advisor / corresponding author', zh: '导师 / 通讯作者', ja: '指導教員 / 責任著者',
  fr: 'Encadrant / auteur correspondant', de: 'Betreuung / Korrespondenzautor',
  es: 'Tutor / autor de correspondencia', pt: 'Orientador / autor correspondente',
  ru: 'Научный руководитель / автор для переписки'
};
const citedBy = {
  en: 'Cited by', zh: '被引', ja: '被引用数', fr: 'Citations',
  de: 'Zitate', es: 'Citas', pt: 'Citações', ru: 'Цитирования'
};
const snapshotLabel = {
  en: 'Citations as of', zh: '引用统计截至', ja: '引用数の集計日', fr: 'Citations au',
  de: 'Zitate vom', es: 'Citas al', pt: 'Citações em', ru: 'Данные на'
};

function Citation({paper, labels}) {
  const [state, setState] = useState('idle');
  const text = paper.authors.join(', ') + ' (' + paper.year + '). ' + paper.title +
    '. ' + paper.publication + '. https://doi.org/' + paper.doi;
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  async function copy() {
    if (state === 'manual') return setState('idle');
    // Some browsers leave clipboard permission requests pending indefinitely.
    const fallback = setTimeout(() => setState('manual'), 1250);
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('manual');
    } finally {
      clearTimeout(fallback);
    }
  }
  return <>
    <button type="button" className="folio-link paper-cite" onClick={copy}
      aria-label={state === 'copied' ? labels.copied : labels.cite} title={labels.cite}>
      <PortfolioIcon size={16} name={{idle: 'copy', copied: 'check', manual: 'close'}[state]}/>
      <span aria-live="polite">{state === 'copied' ? labels.copied : labels.cite}</span>
    </button>
    {state === 'manual' && <textarea aria-label={labels.cite} readOnly value={text}
      autoFocus onFocus={event => event.target.select()}/>}
  </>;
}

export function Publications({labels, locale, pane}) {
  const [selected, setSelected] = useState(() => location.hash.split('/')[1]);
  useEffect(() => {
    const update = () => {
      if (/^#publications?(?:\/|$)/.test(location.hash)) setSelected(location.hash.split('/')[1]);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => {
    const list = pane.current;
    const paper = list.querySelector('.paper[data-selected]');
    if (paper) paper.scrollIntoView({block: 'center'});
    else list.scrollTop = 0;
  }, [selected, pane]);
  return <>
    <Heading title={labels.publications} count={papers.length}>
      <External href={scholar}>Google Scholar</External>
    </Heading>
    <p className="folio-meta paper-author-note">
      <span><b className="paper-star">*</b> {coFirstLabel[locale]}</span>
      <span><b className="paper-dagger">†</b> {advisorLabel[locale]}</span>
    </p>
    <div className="paper-list">
      {papers.map(paper => <article className="paper" key={paper.doi}
        data-selected={selected && paper.work === selected ? '' : undefined}>
        <div className="paper-venue" title={paper.publication}>{paper.venue} <span>{paper.year}</span>
          {paper.citations > 0 && <a className="paper-count" href={paper.scholarUrl} target="_blank"
            rel="noopener noreferrer" title={'Google Scholar · ' + snapshot}>{citedBy[locale]} {paper.citations}</a>}
        </div>
        <div>
          <h2 lang="en"><a href={paper.url} target="_blank" rel="noopener noreferrer">{paper.title}</a></h2>
          <p className="paper-authors">{paper.authors.map((name, i) => {
            const Author = name === 'Mingze Gao' ? 'strong' : 'span';
            return <React.Fragment key={name}>
              {i !== 0 && ', '}
              <Author>{name}
                {paper.coFirstAuthors?.includes(name) && <sup className="paper-star" title={coFirstLabel[locale]}>*</sup>}
                {paper.advisors?.includes(name) && <sup className="paper-dagger" title={advisorLabel[locale]}>†</sup>}
              </Author>
            </React.Fragment>;
          })}</p>
          <div className="folio-actions">
            <External href={paper.pdfUrl} icon="pdf">PDF</External>
            {paper.work && <a className="folio-link" href={'#works/' + paper.work}>
              {labels.viewProject}<PortfolioIcon name="arrow" size={16}/>
            </a>}
            {paper.projectUrl && <External href={paper.projectUrl}>{labels.projectSite}</External>}
            <Citation paper={paper} labels={labels}/>
          </div>
        </div>
      </article>)}
    </div>
    <p className="folio-meta paper-source">Google Scholar · {snapshotLabel[locale]} <time dateTime={snapshot}>{snapshot}</time></p>
  </>;
}
