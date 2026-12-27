import React, { useEffect, useRef, useState } from 'react';
import { fabric, faceWidth, faceHeight, loadPoster, loadQr, paintBadgeBack, paintBadgePortrait, paintStrap } from './badge/print.js';
import { watchPrintProjection } from './badge/print-projection.js';
import './badge/personal-badge.css';

const labels = {
  zh: ['高铭泽的工牌，翻面', '按左右方向键摆动工牌。', '扫码添加高铭泽的微信。个人网站 gaomingze.com'],
  en: ['Flip Mingze Gao’s badge', 'Use the left and right arrow keys to swing the badge.', 'Scan to add Mingze Gao on WeChat. Personal website gaomingze.com'],
  ja: ['高銘澤の名札を裏返す', '左右の矢印キーで名札を揺らせます。', 'QRコードで高銘澤をWeChatに追加。個人サイト gaomingze.com'],
  de: ['Mingze Gaos Ausweis umdrehen', 'Den Ausweis mit den Pfeiltasten schwingen.', 'QR-Code scannen, um Mingze Gao auf WeChat hinzuzufügen. Persönliche Website gaomingze.com'],
  es: ['Girar la credencial de Mingze Gao', 'Usa las flechas izquierda y derecha para balancearla.', 'Escanea el código para añadir a Mingze Gao en WeChat. Sitio personal gaomingze.com'],
  fr: ['Retourner le badge de Mingze Gao', 'Utilisez les flèches gauche et droite pour le balancer.', 'Scannez le code pour ajouter Mingze Gao sur WeChat. Site personnel gaomingze.com'],
  pt: ['Virar o crachá de Mingze Gao', 'Use as setas para a esquerda e para a direita para balançá-lo.', 'Escaneie o código para adicionar Mingze Gao no WeChat. Site pessoal gaomingze.com'],
  ru: ['Перевернуть бейдж Гао Минцзэ', 'Нажмите стрелку влево или вправо, чтобы раскачать бейдж.', 'Отсканируйте код, чтобы добавить Гао Минцзэ в WeChat. Личный сайт gaomingze.com']
};

let previousFace, forgetFace;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let strapTile;
function applyStrapTexture(element) {
  if (!element) return;
  strapTile ??= paintStrap().toDataURL();
  element.style.backgroundImage = `url(${strapTile})`;
}

export default function PersonalBadge({ lang = 'en', active = true, placement = 'home', dropRevision = 0, entrance = null }) {
  const stage = useRef(null);
  const front = useRef(null);
  const reverse = useRef(null);
  const engine = useRef(null);
  const printProjection = useRef(null);
  const side = useRef(false);
  const avatar = useRef(null);
  const artwork = useRef({poster: null, darkPoster: null, qr: null, live: null, dark: false});
  const [isBack, setBack] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [reduced, setReduced] = useState(reducedMotion);
  const prefersStill = useRef(reduced);
  const [unavailable, setUnavailable] = useState(false);
  const [portraitState, setPortraitState] = useState('loading');
  const [posterSettled, setPosterSettled] = useState(false);
  const [warmupExpired, setWarmupExpired] = useState(false);
  const renderer = rendered ? 'webgl' : reduced || unavailable ? 'print' : 'loading';
  const text = labels[lang] ?? labels.en;

  const portraitReady = warmupExpired || portraitState === 'live' || (reduced && portraitState === 'warming')
    || (portraitState === 'fallback' && posterSettled);

  // A stalled model or renderer must not trap visitors behind the curtain.
  // Keep the portrait request alive so it can replace the print in place.
  const waiting = active && (!portraitReady || renderer === 'loading');
  useEffect(() => {
    if (!waiting) return;
    const timeout = setTimeout(() => {
      if (!engine.current && !prefersStill.current) setUnavailable(true);
      setWarmupExpired(true);
    }, 12000);
    return () => clearTimeout(timeout);
  }, [waiting]);

  function changeSide(value) {
    side.current = value;
    avatar.current?.setFront(!value);
    setBack(value);
  }

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => {
      prefersStill.current = media.matches;
      avatar.current?.setReduced(media.matches);
      setReduced(media.matches);
    };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const art = artwork.current;
    function repaint() {
      paintBadgePortrait(front.current, art.live ?? (art.dark ? art.darkPoster : art.poster), art.dark);
      paintBadgeBack(reverse.current, art.qr, art.dark);
      engine.current?.refreshPrint(art.dark);
    }
    function syncTheme() {
      const dark = document.body.hasAttribute('data-ds-dark-theme');
      const key = dark ? 'darkPoster' : 'poster';
      if (!art[key]) loadPoster(dark).then(image => {
        if (!alive || art.dark !== dark) return;
        setPosterSettled(true);
        if (!image) return;
        art[key] = image;
        if (art.dark === dark && !art.live) {
          paintBadgePortrait(front.current, image, dark);
          engine.current?.refreshPortrait();
        }
      });
      if (art.dark !== dark) art.live = null;
      art.dark = dark;
      avatar.current?.setTheme(dark);
      repaint();
    }
    if (previousFace) {
      art.live = previousFace.canvas;
      art.dark = previousFace.dark;
      previousFace = null;
      clearTimeout(forgetFace);
    }
    syncTheme();
    const theme = new MutationObserver(syncTheme);
    theme.observe(document.body, {attributes: true, attributeFilter: ['data-ds-dark-theme']});
    const nameFont = document.fonts?.load('82px "Geist Pixel Square"', 'Mingze Gao').catch(() => null);
    loadQr().then(async qr => {
      if (!alive) return;
      art.qr = qr;
      await Promise.all([nameFont, document.fonts?.ready]);
      if (alive) {
        paintBadgeBack(reverse.current, qr, art.dark);
        engine.current?.refreshBack();
      }
    });
    return () => { alive = false; theme.disconnect(); };
  }, [active]);

  useEffect(() => {
    if (!active || reduced || unavailable) return;
    let alive = true;
    let mounted;
    import('./badge/scene.js').then(({ mountBadge }) => {
      if (!alive) return;
      mounted = mountBadge(stage.current, front.current, reverse.current, {
        placement, back: side.current, onFlip: changeSide, onUnavailable: () => setUnavailable(true)
      });
      if (!mounted) setUnavailable(true);
      engine.current = mounted;
      setRendered(Boolean(mounted));
    }).catch(() => {
      if (alive) setUnavailable(true);
    });
    return () => {
      alive = false;
      mounted?.dispose();
      engine.current = null;
      setRendered(false);
    };
  }, [active, reduced, unavailable, placement]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const art = artwork.current;
    const card = front.current;
    let liveFrames = 0;
    function showPoster() {
      art.live = null;
      card.dataset.portrait = 'static';
      paintBadgePortrait(card, art.dark ? art.darkPoster : art.poster, art.dark);
      engine.current?.refreshPortrait();
      setPortraitState('fallback');
    }
    const url = new URL(`${import.meta.env.BASE_URL}portrait/badge-portrait.js`, document.baseURI).href;
    import(/* @vite-ignore */ url).then(({mountBadgePortrait}) => {
      if (!alive) return;
      avatar.current = mountBadgePortrait(stage.current, {
        dark: art.dark, front: !side.current, reduced: prefersStill.current, onFallback: showPoster,
        onFrame(canvas) {
          art.live = canvas;
          paintBadgePortrait(card, canvas, art.dark);
          engine.current?.refreshPortrait();
          if (++liveFrames === 1) {
            card.dataset.portrait = 'live';
            setPortraitState('warming');
          } else if (liveFrames === 3) {
            // Only changed ASCII frames reach this callback after the first one.
            setPortraitState('live');
          }
        }
      });
    }).catch(() => { if (alive) showPoster(); });
    return () => {
      alive = false;
      avatar.current?.dispose();
      avatar.current = null;
      if (art.live) {
        previousFace = {canvas: art.live, dark: art.dark};
        clearTimeout(forgetFace);
        forgetFace = setTimeout(() => { previousFace = null; }, 15000);
        art.live = null;
      }
    };
  }, [active]);

  useEffect(() => {
    if (active && renderer === 'print') {
      const projection = watchPrintProjection(stage.current, front.current.closest('.personal-badge__assembly'));
      printProjection.current = projection;
      return () => { projection.dispose(); printProjection.current = null; };
    }
  }, [active, renderer]);

  useEffect(() => {
    if (!active || placement !== 'chat' || renderer === 'loading' || !portraitReady) return;
    let cancelled = false, frame = 0;
    const projectionDeadline = performance.now() + 1500;
    function drop() {
      if (cancelled || prefersStill.current) return;
      if (engine.current) engine.current.drop();
      else {
        const fall = front.current.closest('.personal-badge__assembly').getAnimations()[0];
        if (fall) { fall.currentTime = 0; fall.play(); }
        printProjection.current?.measure();
      }
    }
    function prepare() {
      const intro = document.getElementById('site-intro');
      if (intro) {
        window.addEventListener('mingze:site-enter', entrance ? prepare : drop, {once: true});
        intro.setAttribute('data-ready', '');
        return;
      }
      const surface = document.querySelector('.site-bio-texture')?.portraitSurface;
      if (entrance && surface && !surface.hasBadgeShadow(stage.current) && performance.now() < projectionDeadline) {
        frame = requestAnimationFrame(prepare);
        return;
      }
      if (entrance) {
        entrance.ready();
        entrance.released.then(released => { if (released) drop(); });
      } else drop();
    }
    prepare();
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('mingze:site-enter', drop);
      window.removeEventListener('mingze:site-enter', prepare);
    };
  }, [active, placement, portraitReady, renderer, entrance, dropRevision]);

  function flip() {
    if (engine.current) engine.current.flip();
    else changeSide(!side.current);
  }

  function onKeyDown(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) flip();
    } else if (engine.current && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      engine.current.nudge(event.key === 'ArrowRight' ? 1 : -1);
    }
  }

  return <div className="personal-badge" role="button" tabIndex={active ? 0 : -1}
    hidden={!active} data-placement={placement} data-renderer={renderer} data-avatar={portraitState} data-side={isBack ? 'back' : 'front'}
    aria-label={text[0]} aria-pressed={isBack} aria-description={[rendered && text[1], isBack && text[2]].filter(Boolean).join(' ') || undefined}
    onKeyDown={onKeyDown} onClick={event => {
      const activatedByButton = event.detail === 0 && event.target === event.currentTarget;
      if (activatedByButton || (!engine.current && event.target.closest('.personal-badge__card'))) flip();
    }}>
    <div className="personal-badge__still" aria-hidden="true">
      <div className="personal-badge__assembly">
        <div className="personal-badge__hanger">
          <div className="personal-badge__strap" ref={applyStrapTexture} style={{ backgroundColor: fabric.strap }}/>
          <div className="personal-badge__clip"/>
        </div>
        <div className="personal-badge__stock">
          <div className="personal-badge__card">
            <canvas ref={front} data-portrait="static" width={faceWidth} height={faceHeight} className="personal-badge__front"/>
            <canvas ref={reverse} width={faceWidth} height={faceHeight} className="personal-badge__back"/>
          </div>
        </div>
      </div>
    </div>
    <div className="personal-badge__stage" ref={stage}/>
  </div>;
}
