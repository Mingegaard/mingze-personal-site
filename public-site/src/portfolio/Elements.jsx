import React from 'react';
import { PortfolioIcon } from './Icon.jsx';

export const number = value => String(value).padStart(2, '0');
export const asset = path => import.meta.env.BASE_URL + path;

export function Heading({title, count, children}) {
  return <header className="folio-heading" data-enter="">
    <h1>{title}<sup aria-hidden="true">{number(count)}</sup></h1>
    {children}
  </header>;
}

export function ViewSwitch({options, value, change}) {
  return <div className="folio-views">
    {options.map(([id, label]) => <button type="button" key={id} aria-label={label} title={label}
      aria-pressed={value === id} onClick={() => change(id)}>
      <PortfolioIcon name={id}/>
    </button>)}
  </div>;
}

export function External({href, children, icon}) {
  return <a className="folio-link" href={href} target="_blank" rel="noopener noreferrer">
    {icon && <PortfolioIcon name={icon} size={16}/>}{children}
    {!icon && <PortfolioIcon name="outbound" size={16}/>}
  </a>;
}
