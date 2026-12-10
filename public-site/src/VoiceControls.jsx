import React from 'react';

export function VoiceControls({ t, speech, soundOn, onToggleSound }) {
  let statusLabel;
  if (speech.error) {
    statusLabel = speech.error === 'playback-blocked' ? 'voicePlay' : 'voiceFailed';
  } else if (speech.status === 'loading') {
    statusLabel = 'voiceLoading';
  }

  return <>
    <button className="site-voice" type="button" title={t(soundOn ? 'muteSiteSound' : 'unmuteSiteSound')} aria-label={t('siteSound')} aria-pressed={soundOn} onClick={onToggleSound}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4z"/>
        {soundOn ? <><path d="M15 8a6 6 0 0 1 0 8"/><path d="M18 5a10 10 0 0 1 0 14"/></> : <path d="m16 9 6 6m0-6-6 6"/>}
      </svg>
    </button>
    {statusLabel && <div className="site-voice-feedback">
      <span className="site-voice-status" role="status">{t(statusLabel)}</span>
      {speech.error && <button className="site-voice-link" type="button" onClick={speech.retry}>{t('voiceRetry')}</button>}
    </div>}
  </>;
}
