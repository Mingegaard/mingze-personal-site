import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChatHistory } from '../../personal-ocean/src/chat.jsx';
import { HarnessConversation, useHarnessChat } from './HarnessConversation.jsx';
import { useSpeechAvailability } from './useAvatarSpeech.js';
import { PageCurtain } from './PageCurtain.jsx';
import { BadgeIcon } from './BadgeStage.jsx';
import { ProfilePage, ProfileIcon } from '../../personal-ocean/src/profile.jsx';
import { profileLocales } from '../../personal-ocean/src/profile-locales.js';
import { GuestbookPage, GuestbookIcon } from '../../personal-ocean/src/guestbook.jsx';
import { guestbookLocales } from '../../personal-ocean/src/guestbook-locales.js';
import { createGuestbookApi } from '../../personal-ocean/src/guestbook-api.js';
import personalLogo from './assets/mingze-logo-2x.png';
import personalMark from './assets/mingze-mark-2x.png';
import { languages, shellLocales, translator } from './locales.js';
import { settingsLocales } from './settings-locales.js';
import { Settings } from './Settings.jsx';
import { portfolioLabels, portfolioPages } from './portfolio/labels.js';
import { PortfolioIcon } from './portfolio/Icon.jsx';
import '../../personal-ocean/src/ocean.css';
import '../../personal-ocean/src/chat.css';
import '../../personal-ocean/src/profile.css';
import '../../personal-ocean/src/guestbook.css';
import './site.css';
import './badge-stage.css';
import './detail-palette.css';

// A deployment can retire an old tab's lazy chunk. Always release the
// curtain so the visitor can reload the current URL or switch tabs.
function PortfolioRetry({entrance, labels}) {
  useLayoutEffect(() => {
    entrance?.ready();
    document.getElementById('site-intro')?.setAttribute('data-ready', '');
  }, [entrance]);
  return <button type="button" className="site-retry" onClick={() => location.reload()}>{labels.retry}</button>;
}
const loadPortfolio = () => import('./portfolio/Portfolio.jsx').catch(() => ({default: PortfolioRetry}));
const Portfolio = React.lazy(loadPortfolio);

const preferences = {
  locale: 'personal-ocean.site.locale', theme: 'personal-ocean.site.theme', sidebar: 'personal-ocean.site.sidebar',
  fontSize: 'personal-ocean.site.font-size', fontFamily: 'personal-ocean.site.font-family',
  sound: 'personal-ocean.site.sound', autoRead: 'personal-ocean.site.auto-read-replies'
};
const dictionaries = Object.fromEntries(languages.map(([locale]) => [locale, { ...profileLocales[locale], ...shellLocales[locale],...settingsLocales[locale] }]));
function savedPreference(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function savePreference(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
function currentPage() {
  const value = window.location.hash.slice(1).split('/')[0];
  if (value === 'publication') return 'publications';
  return value === 'profile' || value === 'guestbook' || portfolioPages.includes(value) ? value : 'chat';
}
function Icon({ kind, size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'new' ? <><path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5H9l-5 2v-5a8.5 8.5 0 1 1 17-5.5Z"/><path d="M12 7v8M8 11h8"/></> : kind === 'sidebar' ? <><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M9 4v16"/></> : kind === 'close' ? <path d="m6 6 12 12M18 6 6 18"/> : <><path d="m9.6 3-.7 2.1-2 .9-2-.4L3 8.6l1.3 1.7v2.4L3 14.4l1.9 3 2-.4 2 .9.7 2.1h3.8l.7-2.1 2-.9 2 .4 1.9-3-1.3-1.7v-2.4L20 8.6l-1.9-3-2 .4-2-.9-.7-2.1Z"/><circle cx="11.5" cy="11.5" r="3"/></>}
  </svg>;
}
const serverSession = import.meta.env.MODE === 'managed';
export function App() {
  const [locale, setLocale] = useState(() => {
    const saved = savedPreference(preferences.locale, serverSession ? 'zh' : 'en');
    return languages.some(([key]) => key === saved) ? saved : 'en';
  });
  const [theme, setTheme] = useState(() => {
    const saved = savedPreference(preferences.theme, 'light');
    return ['light', 'dark', 'system'].includes(saved) ? saved : 'light';
  });
  // Carry the former speaker button's mute state into the new master volume.
  const [soundOn, setSoundOn] = useState(() =>
    savedPreference(preferences.sound, savedPreference('personal-ocean.site.read-replies', 'on')) !== 'off'
  );
  const [autoReadReplies, setAutoReadReplies] = useState(() => savedPreference(preferences.autoRead, 'on') !== 'off');
  const [desktopWide, setDesktopWide] = useState(() => savedPreference(preferences.sidebar, 'wide') === 'wide');
  const [smallScreen, setSmallScreen] = useState(() => matchMedia('(max-width: 759px)').matches);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const wide = smallScreen ? drawerOpen : desktopWide;
  const setWide = smallScreen ? setDrawerOpen : setDesktopWide;
  useEffect(() => {
    const media = matchMedia('(max-width: 759px)');
    const update = () => { setSmallScreen(media.matches); setDrawerOpen(false); };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const brand = useRef(null);
  const collapseSidebar = () => {
    setWide(false);
    brand.current?.focus();
  };
  const [fontSize,setFontSize]=useState(()=>{
    const saved=Number(savedPreference(preferences.fontSize,'14'));
    return Number.isInteger(saved)&&saved>=12&&saved<=24?saved:14;
  });
  const [fontFamily,setFontFamily]=useState(()=>{
    const saved=savedPreference(preferences.fontFamily,'').trim();
    return saved.length<=200&&CSS.supports('font-family',saved)?saved:'';
  });
  const [page, setPage] = useState(currentPage);
  const chatActive = page === 'chat';
  const [{page: shownPage, entrance}, setView] = useState(() => ({page, entrance: null}));
  const [settings, setSettings] = useState(false);
  const [badgeOpen, setBadgeOpen] = useState(true);
  const [badgeDropRevision, setBadgeDropRevision] = useState(0);
  useLayoutEffect(() => {
    if (!portfolioPages.includes(shownPage) && (shownPage !== 'chat' || !badgeOpen)) {
      entrance?.ready();
      document.getElementById('site-intro')?.setAttribute('data-ready', '');
    }
  }, [shownPage, badgeOpen, entrance]);
  const settingsOpener = useRef(null);
  const [usageRevision, setUsageRevision] = useState(0);
  const api = useMemo(() => createGuestbookApi(serverSession ? {serverSession} : {
    url: import.meta.env.VITE_SUPABASE_URL, publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  }), []);
  const voiceAvailable = useSpeechAvailability(api);
  const store = useHarnessChat(api);
  const t = useMemo(() => translator(dictionaries, locale), [locale]);
  const guestbookT = useMemo(() => translator(guestbookLocales, locale), [locale]);
  const labels = portfolioLabels[locale];
  useEffect(() => {
    document.title = labels[shownPage] ? labels[shownPage] + ' — Mingze Gao' : 'M.GAO — Mingze Gao';
  }, [labels, shownPage]);
  const navigate = useCallback(next => {
    if (currentPage() !== next || window.location.hash.startsWith('#' + next + '/')) window.location.hash = next;
    if (next === 'chat') setBadgeOpen(true);
    setPage(next);
    setDrawerOpen(false);
  }, []);
  const openChat = useCallback(() => navigate('chat'), [navigate]);
  function enterChatFromNav() {
    if (chatActive && badgeOpen) setBadgeDropRevision(revision => revision + 1);
    openChat();
  }
  const startChat = () => { store.newChat(); navigate('chat'); };
  useEffect(() => {
    if (serverSession || !import.meta.env.VITE_SUPABASE_URL) return;
    // Establish the public API connection before the visitor opens the guestbook.
    const link=document.createElement('link');
    link.rel='preconnect';link.href=import.meta.env.VITE_SUPABASE_URL;link.crossOrigin='anonymous';
    document.head.append(link);
    return ()=>link.remove();
  }, []);
  useEffect(() => {
    const update = () => {
      const next = currentPage();
      setPage(next);
      setDrawerOpen(false);
      if (next === 'chat') setBadgeOpen(true);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => { document.documentElement.lang = locale; savePreference(preferences.locale, locale); }, [locale]);
  useEffect(() => { savePreference(preferences.sidebar, desktopWide ? 'wide' : 'compact'); }, [desktopWide]);
  useEffect(() => { savePreference(preferences.sound, soundOn ? 'on' : 'off'); }, [soundOn]);
  useEffect(() => { savePreference(preferences.autoRead, autoReadReplies ? 'on' : 'off'); }, [autoReadReplies]);
  useEffect(()=>{savePreference(preferences.fontSize,String(fontSize));document.documentElement.style.setProperty('--site-chat-font-size',`${fontSize}px`);},[fontSize]);
  useEffect(()=>{savePreference(preferences.fontFamily,fontFamily);if(fontFamily)document.documentElement.style.setProperty('--site-font-family',fontFamily);else document.documentElement.style.removeProperty('--site-font-family');},[fontFamily]);
  useEffect(() => {
    savePreference(preferences.theme, theme);
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.body.toggleAttribute('data-ds-dark-theme', dark);
      document.querySelector('meta[name="theme-color"]').content = dark ? '#141414' : '#ffffff';
    };
    apply(); media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    if (page !== 'profile' || window.__PERSONAL_CODEX_USAGE__) return;
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}profile-usage.json`, { signal: controller.signal }).then(response => response.ok ? response.json() : null).then(data => {
      if (data && typeof data === 'object' && Array.isArray(data.dailyUsageBuckets)) {
        window.__PERSONAL_CODEX_USAGE__ = data;
        setUsageRevision(value => value + 1);
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [page]);
  return <>
    <a className="site-skip" tabIndex={drawerOpen ? -1 : undefined} href="#site-content" onClick={event => {event.preventDefault();document.getElementById('site-content')?.focus();}}>{t('skipContent')}</a>
    <div className="site-shell" data-page={shownPage} data-wide={wide} onKeyDown={event => {
      if (drawerOpen && event.key === 'Escape' && !event.defaultPrevented && !event.target.closest('dialog, [role="menu"]')) {
        event.preventDefault();
        collapseSidebar();
      }
    }}>
      <button className="site-mobile-shade" aria-label={t('collapseSidebar')} aria-hidden={!wide} tabIndex={wide ? 0 : -1} onClick={collapseSidebar}/>
      <aside id="site-sidebar" className="site-sidebar" data-slot="sidebar" aria-label={t('navigation')}>
        <header className="site-brand-row">
          <button
            ref={brand}
            type="button"
            className="site-brand"
            onClick={() => setWide(value => !value)}
            aria-label={`M.GAO · ${t(wide ? 'collapseSidebar' : 'expandSidebar')}`}
            aria-expanded={wide}
            aria-controls="site-sidebar"
            title={t(wide ? 'collapseSidebar' : 'expandSidebar')}
          >
            <img src={personalLogo} width="224" height="41" alt="" aria-hidden="true" className="site-wordmark"/>
            <img src={personalMark} width="48" height="41" alt="" aria-hidden="true" className="site-mark"/>
          </button>
          <button type="button" className="site-icon-button site-collapse" aria-label={t('collapseSidebar')} title={t('collapseSidebar')} aria-hidden={!wide} tabIndex={wide ? 0 : -1} onClick={collapseSidebar}><Icon kind="sidebar" size={18}/></button>
        </header>
        <nav className="site-navigation" aria-label={t('navigation')}>
          <div className={chatActive ? 'chat-nav-row' : undefined}>
            <button type="button" className="site-nav-button" aria-current={chatActive ? 'page' : undefined} title={t('chatPage')} aria-label={t('chatPage')} onClick={enterChatFromNav}><BadgeIcon kind="chat"/><span>{t('chatPage')}</span></button>
            {chatActive && <button className="site-icon-button" type="button" disabled={!wide} aria-hidden={!wide} aria-label={t('newChat')} title={t('newChat')} onClick={startChat}><BadgeIcon kind="plus"/></button>}
          </div>
          {portfolioPages.map(key => <a key={key} className="site-nav-button" href={'#' + key}
            aria-current={page === key ? 'page' : undefined} title={wide ? undefined : labels[key]} aria-label={labels[key]}
            onPointerEnter={loadPortfolio} onFocus={loadPortfolio}
            onClick={event => {
              if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
              event.preventDefault();
              navigate(key);
            }}><PortfolioIcon name={key}/><span>{labels[key]}</span></a>)}
          <button type="button" className="site-nav-button" aria-current={page === 'profile' ? 'page' : undefined} onClick={() => navigate('profile')} title={wide ? undefined : t('profile')} aria-label={t('profile')}><ProfileIcon/><span>{t('profile')}</span></button>
          <button type="button" className="site-nav-button" aria-current={page === 'guestbook' ? 'page' : undefined} onPointerEnter={() => {void api.prefetchList();}} onFocus={() => {void api.prefetchList();}} onPointerDown={() => {void api.prefetchList();}} onClick={() => navigate('guestbook')} title={wide ? undefined : t('guestbook')} aria-label={t('guestbook')}><GuestbookIcon/><span>{t('guestbook')}</span></button>
        </nav>
        {chatActive && (
          <div className="site-history" aria-hidden={!wide} inert={wide ? undefined : ''}>
            <ChatHistory store={store} t={t} wide open={openChat}/>
          </div>
        )}
        <button type="button" ref={settingsOpener} className="site-nav-button site-settings-trigger" onClick={() => setSettings(true)} title={wide ? undefined : t('settings')} aria-label={t('settings')}><Icon kind="settings"/><span>{t('settings')}</span></button>
      </aside>
      <div className="site-pane-frame" aria-hidden="true"/>
      <main id="site-content" className="site-content" tabIndex={-1}>
        {shownPage === 'chat' && <HarnessConversation locale={locale} t={t} store={store}
          voiceAvailable={voiceAvailable} onToggleMotion={() => setAutoReadReplies(on => !on)}
          soundOn={soundOn} onToggleSound={() => setSoundOn(on => !on)} autoReadReplies={autoReadReplies}
          badgeOpen={badgeOpen} setBadgeOpen={setBadgeOpen} dropRevision={badgeDropRevision} entrance={entrance}/>}
        {shownPage === 'profile' && <ProfilePage key={usageRevision} t={t} getLocale={() => locale}/>}
        {shownPage === 'guestbook' && <GuestbookPage t={guestbookT} api={api}/>}
        {portfolioPages.includes(shownPage) && <React.Suspense fallback={null}>
          <Portfolio key={shownPage} page={shownPage} entrance={entrance} locale={locale} labels={labels} closeLabel={t('close')}/>
        </React.Suspense>}
        <PageCurtain destination={page} shown={shownPage} onSwitch={setView} drawerOpen={drawerOpen}/>
      </main>
    </div>
    {settings && <Settings t={t} locale={locale} setLocale={setLocale} theme={theme} setTheme={setTheme} fontSize={fontSize} setFontSize={setFontSize} fontFamily={fontFamily} setFontFamily={setFontFamily}
      voiceAvailable={voiceAvailable} autoReadReplies={autoReadReplies} setAutoReadReplies={setAutoReadReplies} store={store} onClose={() => { setSettings(false); settingsOpener.current?.focus({preventScroll:true}); }}/>}
  </>;
}
