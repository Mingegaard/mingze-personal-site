import React, { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FolderIcon, ProjectNavigation, ProjectPage } from './chat-projects.jsx';
import { ChatRow, useManagementDialog } from './chat-management.jsx';
import { orderedChats } from './chat-store.js';
import { ChatModelSelect, EffortPanel } from './chat-model-select.jsx';

const CHAT_ERROR_KEYS = new Map([
  ['balance', 'chatBalance'],
  ['ip-limit', 'chatBalance'],
  ['timeout', 'chatTimeout'],
  ['upstream-unreachable', 'chatConnectionError'],
  ['busy', 'chatBusy'],
  ['rate-limit', 'chatRateLimited'],
  ['daily-limit', 'chatDailyLimit'],
]);

function fitComposer(input) {
  if (!input) return;
  input.style.height = 'auto';
  const maxHeight = parseFloat(getComputedStyle(input).maxHeight);
  input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`;
  input.style.overflowY = input.scrollHeight > input.clientHeight ? 'auto' : 'hidden';
}

export function PersonalChat({store, t, portrait, welcome, suggestions, backdrop, composerStart, docked = false}) {
  const state = useSyncExternalStore(store.subscribe,store.getSnapshot);
  const chat = state.chats.find(c => c.id === state.selected);
  const history = chat?.messages ?? [];
  const waitingForAudio = !!state.pendingReply && history.at(-1) === state.pendingReply;
  const messages = waitingForAudio ? history.slice(0, -1) : history;
  const project = state.projects.find(p => p.id === state.projectId);
  const active = messages.length > 0;
  const compact = docked || active;
  const separateComposer = docked || Boolean(portrait);
  const showProject = state.projectView && !!project;
  const disclaimerId = useId();
  const shortcutId = useId();
  const end = useRef(null), composerInput = useRef(null);
  useLayoutEffect(() => { fitComposer(composerInput.current); },[state.draft,active,showProject]);
  useEffect(() => {
    const input = composerInput.current;
    if (!input) return;
    let width = input.clientWidth;
    const observer = new ResizeObserver(() => {
      if (input.clientWidth === width) return;
      width = input.clientWidth;
      fitComposer(input);
    });
    observer.observe(input);
    return () => observer.disconnect();
  },[showProject]);
  const hasPortrait = Boolean(portrait);
  const latest = messages.at(-1);
  useLayoutEffect(() => {
    const list = end.current?.parentElement;
    if (!list) return;
    if (docked) {
      list.scrollTop = list.scrollHeight;
    } else if (hasPortrait && latest?.role === 'assistant' && !state.busy && !waitingForAudio) {
      const reply = list.querySelector('.personal-message:last-of-type');
      if (reply) list.scrollTop += reply.getBoundingClientRect().top - list.getBoundingClientRect().top;
    } else {
      end.current.scrollIntoView({block: 'nearest'});
    }
  }, [latest, state.busy, waitingForAudio, hasPortrait, docked]);
  if (showProject) return <ProjectPage project={project} state={state} store={store} t={t}>{backdrop}</ProjectPage>;
  const disclaimer = <p id={disclaimerId} className="personal-chat-disclaimer" aria-hidden={!active || undefined}>{t('chatDisclaimer')}</p>;
  const modelProps = {selection: state.selection, onSelect: store.setSelection, disabled: state.busy, t};
  const starter = t(welcome ? 'studioPlaceholder' : 'chatPlaceholder');
  const suggestion = history.length === 0 ? starter : latest?.role === 'assistant' ? latest.followUp : '';
  const showHint = docked && !!suggestion && !state.draft && !state.busy && !waitingForAudio && !state.error;
  const prompt = docked ? (showHint ? suggestion : t('chatInputPrompt')) : starter;
  const insertLabel = showHint ? t('chatInsertSuggestion', {question: suggestion}) : '';
  const description = [showHint && shortcutId, active && disclaimerId].filter(Boolean).join(' ') || undefined;
  function acceptSuggestion() {
    store.draft(suggestion);
    composerInput.current?.focus({preventScroll: true});
  }
  const input = <textarea ref={composerInput} aria-label={docked ? t('chatInputPrompt') : t('chatPlaceholder')}
    aria-describedby={description} aria-keyshortcuts={showHint ? 'Tab' : undefined}
    placeholder={prompt} maxLength={8000} value={state.draft} onChange={e => store.draft(e.target.value)}
    rows={portrait || compact ? 1 : 3} onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
      if (event.key === 'Tab' && showHint && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        acceptSuggestion();
      } else if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        void store.send();
      }
    }}/>;
  const composer = (
      <div className="personal-chat-compose-area">
        {!docked && active && disclaimer}
        <div className={docked ? 'chat-composer-shell' : undefined} style={docked ? undefined : {display:'contents'}}>
        {docked && <EffortPanel {...modelProps} inline/>}
        <form className="personal-chat-composer" data-composer-card onSubmit={event => {event.preventDefault(); void store.send();}}>
          {portrait && <span className="studio-input-prompt" aria-hidden="true">›</span>}
          {docked ? <div className="personal-compose-field" data-suggested={showHint || undefined}>
            {input}
            {showHint && <div className="personal-compose-hint">
              <span aria-hidden="true">{suggestion}</span>{'\u2060'}
              <button id={shortcutId} type="button" className="personal-tab-key" onClick={acceptSuggestion}
                aria-label={insertLabel} title={insertLabel}>
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 8h9M7.5 4.5 11 8l-3.5 3.5M14 4v8"/>
                </svg>Tab
              </button>
            </div>}
          </div> : input}
          <div className="personal-chat-actions">
            {composerStart}
            <ChatModelSelect {...modelProps} inlineEffort={docked}/>
            {state.busy ? <button className="personal-chat-submit" type="button" aria-label={t('chatStop')} onClick={store.stop}>■</button> :
              <button className="personal-chat-submit" type="submit" disabled={!state.draft.trim()} aria-label={t('chatSend')}>{portrait ? '→' : '↑'}</button>}
          </div>
          {state.error && <p className="personal-chat-error" role="alert">{t(CHAT_ERROR_KEYS.get(state.error) ?? 'chatError')}</p>}
        </form>
        </div>
        {docked && disclaimer}
        {state.storageError && <p className="personal-chat-error" role="alert">{t('chatStorageError')}</p>}
      </div>
  );
  return <section className="personal-chat" data-phase={compact ? 'active' : 'hero'} data-docked={docked || undefined} data-with-portrait={portrait ? '' : undefined} aria-label={t('chatLabel')}>
    {portrait}
    {backdrop}
    <div className="personal-chat-scroll">
      {project && <button type="button" className="personal-chat-project-context" onClick={()=>store.openProject(project.id)}><FolderIcon/><span>{project.name}</span></button>}
      {messages.length === 0 ? (suggestions ?? (!docked && (welcome || <h1 className="personal-chat-title">{t('homeTitle')}</h1>))) :
        <div className="personal-chat-messages" aria-live="polite">
          {messages.map((message,index) => <article key={index} className={`personal-message personal-message-${message.role}`} aria-label={t(message.role === 'user' ? 'chatYou' : 'chatAssistant')}>
            {portrait && <p className="studio-speaker"><span aria-hidden="true"/>{message.role === 'user' ? t('chatYou') : 'Mingze Gao'}</p>}
            <div>{message.content}</div>
          </article>)}
          {(state.busy || waitingForAudio) && <p className={portrait ? 'personal-chat-status site-reply-wait' : 'personal-chat-status'} role="status" aria-atomic="true">
            {portrait && <span className="site-reply-wait-dots" aria-hidden="true"><i/><i/><i/></span>}
            <span>{t(waitingForAudio ? 'voiceLoading' : 'chatThinking')}</span>
          </p>}
          <div ref={end}/>
        </div>}
      {!separateComposer && composer}
    </div>
    {separateComposer && composer}
  </section>;
}

export function ChatHistory({store,t,open,wide}) {
  const state = useSyncExternalStore(store.subscribe,store.getSnapshot);
  const [showArchived,setShowArchived] = useState(false);
  const management = useManagementDialog({store,t});
  if (!wide) return null;
  const recent=orderedChats(state.chats.filter(chat=>!chat.projectId&&!chat.archived));
  const archived=state.chats.filter(chat=>chat.archived);
  return <section className="personal-chat-history" aria-label={t('chatHistory')}>
    <ProjectNavigation state={state} store={store} t={t} open={open} request={management.request}/>
    <h2 className="personal-recent-heading">{t('chatRecent')}</h2>
    {recent.length ? recent.map(chat=><ChatRow key={chat.id} chat={chat} state={state} store={store} t={t} open={open} request={management.request}/>) : <p>{t('chatHistoryEmpty')}</p>}
    {archived.length>0&&<>
      <button type="button" className="personal-archive-heading" aria-expanded={showArchived} onClick={()=>setShowArchived(value=>!value)}>{t('manageArchived')} <span>{archived.length}</span><span>{showArchived?'⌃':'⌄'}</span></button>
      {showArchived&&archived.map(chat=><ChatRow key={chat.id} chat={chat} state={state} store={store} t={t} open={open} request={management.request}/>)}
    </>}
    {state.storageError&&<p role="alert">{t('chatStorageError')}</p>}
    {management.dialog}
  </section>;
}
