import React, { useEffect, useId, useRef, useState } from 'react';
import { CHAT_MODELS, CHAT_EFFORTS } from '../chat-options.mjs';
import evolutionSprite from './assets/reasoning-evolution-ui.png';

function EffortHelp({t, open}) {
  const id = useId(), tooltip = useRef(null), trigger = useRef(null);
  const [position, setPosition] = useState({});
  const hide = () => tooltip.current?.hidePopover();
  const show = () => {
    const tip = tooltip.current, button = trigger.current;
    if (!tip || !button) return;
    const rect = button.getBoundingClientRect(), width = Math.min(280, window.innerWidth-32);
    tip.showPopover();
    setPosition({width,left:Math.max(16,Math.min(rect.right-width,window.innerWidth-width-16)),top:rect.bottom+6});
    requestAnimationFrame(()=>{
      const height = tip.getBoundingClientRect().height;
      setPosition({width,left:Math.max(16,Math.min(rect.right-width,window.innerWidth-width-16)),
        top:rect.top-height-8>=12?rect.top-height-8:Math.min(rect.bottom+6,window.innerHeight-height-12)});
    });
  };
  useEffect(()=>{if(!open)hide();},[open]);
  return <div className="personal-effort-help" onPointerEnter={show} onPointerLeave={()=>{if(document.activeElement!==trigger.current)hide();}}>
    <button ref={trigger} type="button" className="personal-effort-help-button" aria-label={t('chatEffortHelp')} aria-describedby={id}
      onFocus={show} onBlur={hide} onClick={show}
      onKeyDown={event=>{if(event.key==='Escape'&&tooltip.current.matches(':popover-open')){event.preventDefault();event.stopPropagation();hide();}}}>
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.4"/><path d="M7.9 7.5a2.15 2.15 0 0 1 4.2.6c0 1.5-2.1 1.6-2.1 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><circle cx="10" cy="13.9" r=".8" fill="currentColor"/></svg>
    </button>
    <div ref={tooltip} id={id} popover="manual" role="tooltip" className="personal-effort-help-tooltip" style={position}>{t('chatEffortNotice')}</div>
  </div>;
}

// Tight frame bounds keep each pose readable inside the compact slider thumb.
const evolutionFrames = [[55,367,340,308],[473,225,314,450],[859,116,316,558],[1262,69,420,606],[1729,55,388,620]];
function EvolutionFigure({index, ready}) {
  const id = useId(), clipId = `${id}-clip`, outlineId = `${id}-outline`;
  const [x,y,width,height] = evolutionFrames[index] ?? evolutionFrames[0];
  const unit = Math.max(width / 48, height / 52);
  const outline = unit * 1.2;
  const pad = unit * 6;
  return <svg className="personal-effort-figure" viewBox={`0 0 ${width} ${height}`} style={{visibility:ready?'visible':'hidden'}} aria-hidden="true" focusable="false">
    <defs>
      <clipPath id={clipId}><rect width={width} height={height}/></clipPath>
      <filter id={outlineId} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x={-pad} y={-pad} width={width+pad*2} height={height+pad*2} colorInterpolationFilters="sRGB">
        <feComponentTransfer in="SourceAlpha" result="outlineAlpha"><feFuncA type="linear" slope="2" intercept="-.5"/></feComponentTransfer>
        <feMorphology in="outlineAlpha" operator="dilate" radius={unit} result="closedGaps"/>
        <feMorphology in="closedGaps" operator="erode" radius={unit} result="silhouette"/>
        <feMorphology in="silhouette" operator="dilate" radius={outline} result="expanded"/>
        <feComposite in="expanded" in2="silhouette" operator="out" result="rim"/>
        <feFlood floodColor="var(--effort-figure-outline)"/>
        <feComposite in2="rim" operator="in" result="blueOutline"/>
        <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="figureTone"/>
        <feComponentTransfer in="figureTone" result="lightFigure">
          <feFuncR type="table" tableValues=".141 .239 .447 .714 .933"/>
          <feFuncG type="table" tableValues=".282 .420 .588 .796 .953"/>
          <feFuncB type="table" tableValues=".435 .620 .749 .894 .980"/>
          <feFuncA type="linear" slope="1.2" intercept="-.04"/>
        </feComponentTransfer>
        <feMerge><feMergeNode in="blueOutline"/><feMergeNode in="lightFigure"/></feMerge>
      </filter>
    </defs>
    {/* Scale the cropped artwork before the fixed-radius outline is generated. */}
    <g filter={`url(#${outlineId})`}>
      <g className="personal-effort-figure-motion">
        <g clipPath={`url(#${clipId})`}><image href={evolutionSprite} x={-x} y={-y} width="2172" height="724"/></g>
      </g>
    </g>
  </svg>;
}
const accentColors = ['cyan', 'red', 'orange', 'yellow'];
function EffortTrail() {
  const id = useId(), gradientId = `${id}-gradient`, pixelGradientId = `${id}-pixel-gradient`;
  const trail = useRef(null);
  const [{width, height}, setSize] = useState({width:0, height:0});
  useEffect(()=>{
    const observer = new ResizeObserver(([entry])=>{
      const {width, height} = entry.contentRect;
      setSize({width, height});
    });
    // The fill animates; the grid must stay anchored to the full track.
    observer.observe(trail.current.closest('.personal-effort-track'));
    return ()=>observer.disconnect();
  },[]);
  const cellSize = 4, gap = 2, pitch = cellSize + gap;
  const columns = Math.floor(width / pitch), rows = Math.floor(height / pitch);
  // With an even row count the middle pair meets the curved part of the cap.
  const startX = width - columns * pitch - (rows % 2 === 0 ? 1 : 0);
  const startY = (height - rows * pitch + gap) / 2;
  const radius = height / 2;
  let accentIndex = 0;
  return <svg ref={trail} className="personal-effort-trail" width="100%" height="100%" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={gradientId}>
        <stop stopColor="var(--effort-pixel-blue)" stopOpacity="0"/>
        <stop offset=".2" stopColor="var(--effort-pixel-blue)" stopOpacity=".01"/>
        <stop offset=".55" stopColor="var(--effort-pixel-blue)" stopOpacity=".12"/>
        <stop offset="1" stopColor="var(--effort-pixel-blue)" stopOpacity=".94"/>
      </linearGradient>
      <linearGradient id={pixelGradientId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={width || 1} y2="0">
        <stop stopColor="var(--effort-trail-start)" stopOpacity="0"/>
        <stop offset=".12" stopColor="var(--effort-trail-start)" stopOpacity=".04"/>
        <stop offset=".35" stopColor="var(--effort-trail-start)" stopOpacity=".24"/>
        <stop offset=".65" stopColor="var(--effort-trail-middle)" stopOpacity=".72"/>
        <stop offset=".85" stopColor="var(--effort-trail-end)" stopOpacity=".95"/>
        <stop offset="1" stopColor="var(--effort-trail-end)"/>
      </linearGradient>
    </defs>
    <g className="personal-effort-gradient-layer"><rect className="personal-effort-glow" width="100%" height="100%" fill={`url(#${gradientId})`}/></g>
    <g className="personal-effort-pixel-layer">{Array.from({length:columns*rows},(_,i)=>{
      const row=Math.floor(i/columns),col=i%columns,seed=(i*37+row*13)%101;
      const x = startX + col * pitch, y = startY + row * pitch;
      // Keep the outermost square corners inside the rail's one-pixel rim.
      const dy = Math.max(Math.abs(y-radius), Math.abs(y+cellSize-radius));
      const inset = radius - Math.sqrt(Math.max(0, (radius-1)**2 - dy**2));
      if (x < inset || x+cellSize > width-inset) return null;
      const progress=col/Math.max(1,columns-1);
      const duration=.85+seed*.0065;
      const phase=((i*61+row*29)%103)/103;
      const accentHash=(col*37+row*19)%97;
      const accent = progress > .12 && accentHash < 12 ? accentColors[accentIndex++ % accentColors.length] : null;
      const cell={x,y,width:cellSize,height:cellSize,rx:.4};
      // One gradient spans the whole trail; twinkling never erases its rightward build-up.
      return <g key={i}>
        <rect {...cell} className="personal-effort-pixel" fill={`url(#${pixelGradientId})`}
          style={{'--pixel-duration':`${duration}s`,'--pixel-delay':`${-duration*phase}s`,'--pixel-dim':.1+progress*.48,'--pixel-mid':.3+progress*.42,'--pixel-rest':.72+progress*.28}}/>
        {accent&&<rect {...cell} className="personal-effort-accent" fill={`var(--effort-accent-${accent})`}
          style={{'--accent-duration':`${2.2+seed*.012}s`,'--accent-delay':`${-phase*(2.2+seed*.012)}s`,'--accent-peak':.9*Math.pow(progress,1.35),'--accent-rest':.48*progress}}/>}
      </g>;
    })}</g>
  </svg>;
}
function EffortAura() {
  const haloId = `${useId()}-halo`;
  return <svg className="personal-effort-aura" viewBox="-42 -42 84 84" aria-hidden="true" focusable="false">
    <defs><radialGradient id={haloId}><stop stopColor="currentColor" stopOpacity=".42"/><stop offset=".55" stopColor="currentColor" stopOpacity=".22"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient></defs>
    <ellipse className="personal-effort-bloom-halo" rx="23" ry="33" fill={`url(#${haloId})`}/>
    <g transform="scale(.62 1)">
    {Array.from({length:12},(_,i)=><g key={i} transform={`rotate(${i*30+8})`}>
      <g className="personal-effort-ray" style={{'--ray-delay':`${-i*.13}s`}}>
        <path d="M 22 0 H 36" stroke="currentColor" strokeWidth=".9" strokeDasharray="1 2.5"/>
        {i%2===0&&<rect x="31" y="-1.2" width="2.4" height="2.4" rx=".3" fill="currentColor"/>}
      </g>
    </g>)}
    {Array.from({length:16},(_,i)=><g key={`burst-${i}`} transform={`rotate(${i*22.5})`}>
      <g className="personal-effort-burst-ray" style={{'--burst-delay':`${.1+(i%4)*.025}s`}}>
        <path d="M 20 0 H 31" stroke="currentColor" strokeWidth="1" strokeDasharray="1 3"/>
        <rect x="33" y="-1.3" width="2.6" height="2.6" rx=".35" fill="currentColor"/>
      </g>
    </g>)}
    </g>
  </svg>;
}
export function EffortPanel({selection, onSelect, disabled, t, inline = false, active = true, id, menuRef, position, onEscape}) {
  const [spriteReady, setSpriteReady] = useState(false);
  useEffect(() => {
    let active = true;
    // Preload outside the hidden popover and reveal only a fully decoded image.
    // Otherwise browsers can paint a partly downloaded PNG into the SVG filter.
    const image = new Image();
    image.src = evolutionSprite;
    image.decode().then(() => { if (active) setSpriteReady(true); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [bloom, setBloom] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef(null);
  const effort = t('chatEffort_' + selection.reasoningEffort);
  const effortIndex = CHAT_EFFORTS.indexOf(selection.reasoningEffort);
  const selectEffort = level => {
    if (level === selection.reasoningEffort) return;
    setBloom(level === 'max');
    onSelect({...selection,reasoningEffort:level});
  };
  const endDrag = () => {dragStart.current=null;setDragging(false);};
  useEffect(() => {
    if (!active) { dragStart.current = null; setDragging(false); setBloom(false); }
  }, [active]);
  return <div id={id} ref={menuRef} popover={inline ? undefined : "auto"} role={inline ? "group" : "dialog"} aria-label={t('chatEffort')}
      className="personal-model-menu personal-effort-menu" data-inline={inline || undefined} data-effort={selection.reasoningEffort} data-dragging={dragging||undefined}
      data-bloom={bloom&&active&&selection.reasoningEffort==='max'||undefined} tabIndex={inline ? undefined : -1}
      style={{...position,'--effort-ratio':effortIndex/(CHAT_EFFORTS.length-1)}}
      onKeyDown={event=>{if(!inline && event.key==='Escape'){event.preventDefault();onEscape();}}}>
      <div className="personal-effort-header">
        <div className="personal-effort-heading"><span>{t('chatEffort')}</span><span className="personal-effort-current">{effort}</span></div>
        <EffortHelp t={t} open={active}/>
      </div>
      <div className="personal-effort-slider">
        <div className="personal-effort-track" aria-hidden="true"><div className="personal-effort-fill"><EffortTrail/></div></div>
        <div className="personal-effort-ticks" aria-hidden="true">{CHAT_EFFORTS.map(level=><i key={level}/>)}</div>
        <div className="personal-effort-thumb" aria-hidden="true"><EffortAura/>
          {CHAT_EFFORTS.map((level,index)=><div key={level} className="personal-effort-pose" data-active={index===effortIndex} data-level={level}>
            <EvolutionFigure index={index} ready={spriteReady}/>
          </div>)}
        </div>
        <input type="range" min="0" max={CHAT_EFFORTS.length-1} step="1" value={effortIndex} disabled={disabled}
          aria-label={t('chatEffort')} aria-valuetext={effort}
          onPointerDown={event=>{dragStart.current=event.clientX;event.currentTarget.setPointerCapture(event.pointerId);}}
          onPointerMove={event=>{if(dragStart.current!==null&&Math.abs(event.clientX-dragStart.current)>3)setDragging(true);}}
          onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
          onChange={event=>selectEffort(CHAT_EFFORTS[Number(event.target.value)])}/>
      </div>
      {!inline && <div className="personal-effort-endpoints"><span>{t('chatEffortPrimitive')}</span><span>{t('chatEffortSmart')}</span></div>}
    </div>;
}

export function ChatModelSelect({selection, onSelect, disabled, t, inlineEffort = false}) {
  const [open, setOpen] = useState(null);
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState({});
  const modelMenu = useRef(null), modelTrigger = useRef(null);
  const effortMenu = useRef(null), effortTrigger = useRef(null);
  const modelId = useId(), effortId = useId();
  const model = CHAT_MODELS.find(item => item.id === selection.model) ?? CHAT_MODELS[0];
  const effort = t('chatEffort_' + selection.reasoningEffort);
  const refs = kind => kind === 'model' ? [modelMenu,modelTrigger] : [effortMenu,effortTrigger];
  const close = kind => { const [menu,trigger]=refs(kind);menu.current?.hidePopover();setOpen(null);trigger.current?.focus(); };
  const show = kind => {
    if (disabled) return;
    const [menu,trigger] = refs(kind);
    if (menu.current.matches(':popover-open')) {close(kind);return;}
    const rect = trigger.current.getBoundingClientRect();
    const width = Math.min(kind==='effort'?340:300,window.innerWidth-24);
    setPosition({width,left:Math.max(12,Math.min(rect.right-width,window.innerWidth-width-12)),bottom:Math.max(12,window.innerHeight-rect.top+8),maxHeight:Math.max(100,rect.top-20)});
    setSearch(''); setOpen(kind); menu.current.showPopover();
    requestAnimationFrame(()=>{if(kind==='effort')menu.current?.querySelector('input[type="range"]')?.focus({preventScroll:true});else menu.current?.querySelector('input, button')?.focus();});
  };
  // Listen to the native event so outside clicks and Escape also reset the trigger.
  useEffect(()=>{
    const cleanups=(inlineEffort ? ['model'] : ['model','effort']).map(kind=>{
      const element=refs(kind)[0].current;
      const toggle=event=>{setOpen(current=>event.newState==='open'?kind:current===kind?null:current);};
      element.addEventListener('toggle',toggle);
      return ()=>element.removeEventListener('toggle',toggle);
    });
    return ()=>cleanups.forEach(cleanup=>cleanup());
  },[inlineEffort]);
  useEffect(()=>{
    if(!open)return;
    const place=()=>{
      const [menu,trigger]=refs(open);
      const r=trigger.current.getBoundingClientRect(),width=Math.min(open==='effort'?340:300,window.innerWidth-24);
      const height=Math.min(menu.current.scrollHeight+2,window.innerHeight-24);
      const above=r.top-height-8;
      const top=above>=12?above:Math.max(12,Math.min(r.bottom+8,window.innerHeight-height-12));
      setPosition({width,left:Math.max(12,Math.min(r.right-width,window.innerWidth-width-12)),top,maxHeight:window.innerHeight-24});
    };
    const frame=requestAnimationFrame(place);
    window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[open]);
  const navigateModels = event => {
    if (event.key === 'Escape') {event.preventDefault();close('model');return;}
    if (event.target.tagName === 'INPUT' && !['ArrowDown','ArrowUp'].includes(event.key)) return;
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const items = [...modelMenu.current.querySelectorAll('button:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length-1 : (index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
    items[next]?.focus();
  };
  return <div className="personal-model-select">
    {!inlineEffort && <button ref={effortTrigger} type="button" className="personal-effort-trigger" disabled={disabled}
      aria-haspopup="dialog" aria-controls={effortId} aria-expanded={open==='effort'} aria-label={`${t('chatEffort')}: ${effort}`}
      title={`${t('chatEffort')}: ${effort}`} onClick={()=>show('effort')}>
      <span>{effort}</span>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>}
    <button ref={modelTrigger} type="button" className="personal-model-trigger" disabled={disabled}
      aria-haspopup="menu" aria-controls={modelId} aria-expanded={open==='model'} aria-label={`${t('chatSelectModel')}: ${model.name}`} onClick={()=>show('model')}>
      <span className="personal-model-name">{model.name}</span>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>
    {!inlineEffort && <EffortPanel {...{selection,onSelect,disabled,t}} active={open==='effort'} id={effortId}
      menuRef={effortMenu} position={position} onEscape={()=>close('effort')}/>}
    <div id={modelId} ref={modelMenu} popover="auto" role="menu" aria-label={t('chatSelectModel')} className="personal-model-menu" style={position}
      onKeyDown={navigateModels}>
      {CHAT_MODELS.length>1&&<input type="search" placeholder={t('chatSearchModels')} aria-label={t('chatSearchModels')} value={search} onChange={event=>setSearch(event.target.value)}/>}
      {CHAT_MODELS.filter(item=>item.name.toLowerCase().includes(search.toLowerCase())).map(item=><button key={item.id} type="button" role="menuitemradio"
        aria-checked={selection.model===item.id} onClick={()=>{onSelect({...selection,model:item.id});close('model');}}>
        <span>{item.name}</span><span className="personal-model-check">{selection.model===item.id?'✓':''}</span>
      </button>)}
    </div>
  </div>;
}
