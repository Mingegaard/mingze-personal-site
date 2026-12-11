import React, { useId, useRef } from 'react';
import PersonalBadge from './PersonalBadge.jsx';

const icons = {
  home: <><path d="m3 10 9-7 9 7v10H4V10"/><path d="M9 20v-7h6v7"/></>,
  chat: <path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5H9l-5.5 1.5L5 17a8.5 8.5 0 1 1 15.5-5.5Z"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  badge: <><rect x="5" y="5.5" width="14" height="15.5" rx="2.3"/><path d="M10 5.5V3h4v2.5M9 16h6"/><circle cx="12" cy="11" r="1.6"/></>,
  close: <path d="m7 7 10 10M17 7 7 17"/>,
  arrow: <path d="M4.5 12h15m-6-6 6 6-6 6"/>,
};

export function BadgeIcon({kind}) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[kind]}</svg>;
}

export function BadgeHome({locale, t, openChat}) {
  return <section className="badge-home" aria-labelledby="badge-home-title">
    <div className="badge-home-stage"><PersonalBadge lang={locale} active/></div>
    <div className="badge-home-footer">
      <div className="badge-home-name">
        <h1 id="badge-home-title">{t('badgeOwner')}</h1>
        <p>{t('badgeDiscipline')}</p>
      </div>
      <div className="badge-home-actions">
        <p>{t('badgeGesture')}</p>
        <a className="enter-chat" href="#chat" onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          event.preventDefault();
          openChat();
        }}>{t('enterChat')}<BadgeIcon kind="arrow"/></a>
      </div>
    </div>
  </section>;
}

export function ChatLanyard({locale, t, open, setOpen, dropRevision, entrance}) {
  const id = useId();
  const toggle = useRef(null);
  return <>
    <button type="button" ref={toggle} className="chat-badge-toggle"
      aria-expanded={open} aria-controls={id} aria-label={open ? t('hideBadge') : t('showBadge')}
      title={open ? t('hideBadge') : t('showBadge')} onClick={() => setOpen(!open)}>
      <BadgeIcon kind="badge"/>
    </button>
    <div id={id} hidden={!open} className="chat-badge-backdrop"
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          setOpen(false);
          toggle.current?.focus({preventScroll:true});
        }
      }}>
      {open && <PersonalBadge lang={locale} placement="chat" dropRevision={dropRevision} entrance={entrance} active/>}
    </div>
  </>;
}
