import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PersonalChat } from '../../personal-ocean/src/chat.jsx';
import { createChatStore } from '../../personal-ocean/src/chat-store.js';
import { useAvatarSpeech } from './useAvatarSpeech.js';
import { VoiceControls } from './VoiceControls.jsx';
import { ChatLanyard } from './BadgeStage.jsx';
import { voiceLocales } from './voice-locales.js';
import '../../personal-ocean/src/chat.css';
import './harness-conversation.css';

export function useHarnessChat(api) {
  const [store] = useState(() => {
    // The local preview supplies its own chat API even when the guestbook is hosted.
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
    return createChatStore({ requestChat: local ? undefined : api?.requestChat });
  });
  useEffect(() => () => store.dispose(), [store]);
  return store;
}

export function HarnessConversation({ locale, t, store, badgeOpen, setBadgeOpen, dropRevision, entrance, soundOn, onToggleSound, autoReadReplies }) {
  const desk = useRef(null);
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const speech = useAvatarSpeech(store, voiceAvailable && autoReadReplies, soundOn);
  const translate = useCallback(
    (key, values) => voiceLocales[locale]?.[key] ?? t(key, values),
    [locale, t]
  );

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !matchMedia('(pointer: coarse)').matches) return;
    // In Safari the software keyboard can resize only the visual viewport.
    const fit = () => {
      desk.current.style.maxHeight = viewport.scale === 1
        ? `${Math.round(viewport.offsetTop + viewport.height)}px` : '';
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, []);

  useEffect(() => {
    if (!speech.supported) return;
    const controller = new AbortController();
    fetch('/api/personal-speech/status', { signal: controller.signal, credentials: 'same-origin' })
      .then(response => response.ok && response.headers.get('content-type')?.includes('application/json')
        ? response.json() : null)
      .then(status => {
        if (!controller.signal.aborted) setVoiceAvailable(status?.configured === true);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [speech.supported]);

  return <div ref={desk} className="harness-conversation chat-desk" data-badge-open={badgeOpen}>
    <PersonalChat store={store} t={translate} docked
      composerStart={<div className="harness-voice"><VoiceControls t={translate} speech={speech} soundOn={soundOn} onToggleSound={onToggleSound}/></div>}
      backdrop={<ChatLanyard locale={locale} t={t} open={badgeOpen} setOpen={setBadgeOpen} dropRevision={dropRevision} entrance={entrance}/>}/>
  </div>;
}
