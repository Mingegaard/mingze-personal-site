import React from 'react';

export function LipMotionControl({ t, enabled, onToggle }) {
  return <button type="button" className="site-voice" aria-label={t('animateReplies')} title={t('animateReplies')} aria-pressed={enabled} onClick={onToggle}>
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5"/>
      <path d="M9 9v1m6-1v1"/>
      {enabled ? <path d="M8 14h8a4.3 4.3 0 0 1-8 0Z"/> : <path d="M9 15h6"/>}
    </svg>
  </button>;
}

export function VoiceControls({ t, speech, soundOn, onToggleSound }) {
  const loading = speech.status === 'loading';
  const action = t(soundOn ? 'muteSiteSound' : 'unmuteSiteSound');
  return <>
    <button className="site-voice" type="button" title={loading ? t('voiceLoading') : action} aria-label={t('siteSound')}
      aria-pressed={soundOn} aria-busy={loading || undefined} onClick={onToggleSound}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4z"/>
        {soundOn ? <><path d="M15 8a6 6 0 0 1 0 8"/><path d="M18 5a10 10 0 0 1 0 14"/></> : <path d="m16 9 6 6m0-6-6 6"/>}
      </svg>
    </button>
    {loading && <span className="site-voice-loading" role="status">{t('voiceLoading')}</span>}
    {speech.error && <div className="site-voice-feedback">
      <span className="site-voice-status" role="status">{t(speech.error === 'playback-blocked' ? 'voicePlay' : 'voiceFailed')}</span>
      {speech.retryable !== false && <button className="site-voice-link" type="button" onClick={speech.retry}>{t('voiceRetry')}</button>}
    </div>}
  </>;
}
