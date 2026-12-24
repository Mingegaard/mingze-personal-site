import { readChatResponse } from './chat-response.js';
import { DEFAULT_SELECTION, validSelection, normalizeSelection } from '../chat-options.mjs';
const KEY = 'personal-ocean.chats.v1';
const SELECTION_VERSION = 2;
// Version each preference and conversation, including historic uses of the same model ID.
// Older formats fall back to the current default.
const restoreSelection = (value, version) => version === SELECTION_VERSION ? normalizeSelection(value) : {...DEFAULT_SELECTION};
export const orderedChats = chats => [...chats].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
export function createChatStore({requestChat} = {}) {
  let saved = [], projects = [];
  try {
    const data = JSON.parse(localStorage.getItem(KEY + '.projects'));
    const legacy = data === null ? JSON.parse(localStorage.getItem(KEY)) : data?.chats;
    if (Array.isArray(data?.projects)) projects = data.projects
      .filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim())
      .map(p => ({id:p.id, name:p.name.slice(0,80)}));
    const projectIds = new Set(projects.map(p => p.id));
    if (Array.isArray(legacy)) saved = legacy
      .filter(c => c && typeof c.id === 'string' && typeof c.title === 'string' && Array.isArray(c.messages))
      .map(c => ({...c, selection:restoreSelection(c.selection,c.selectionVersion), selectionVersion:SELECTION_VERSION, projectId:projectIds.has(c.projectId) ? c.projectId : null,
        messages:c.messages.filter(m => ['user','assistant'].includes(m?.role) && typeof m.content === 'string')}));
  } catch {}
  let selection = DEFAULT_SELECTION;
  try { const savedSelection = JSON.parse(localStorage.getItem(KEY + '.selection')); selection = restoreSelection(savedSelection,savedSelection?.selectionVersion); } catch {}
  let state = { chats:saved, projects, expandedProjects:[], projectId:null, projectView:false, selected:null, busy:false, pendingReply:null, streamText:'', error:null, storageError:false, draft:'', selection };
  // Only the draft field and the current reply need updates for every
  // keystroke or token. Keep history and navigation snapshots stable.
  const viewOf = ({draft, streamText, pendingReply, ...view}) => view;
  let view = viewOf(state);
  const listeners = new Set();
  let controller, finishing;
  let replyPresenter;
  const publish = (patch, persist = true) => {
    if (patch.busy === false || 'selected' in patch) {
      patch = {streamText:'', pendingReply:null, ...patch};
    }
    state = {...state, ...patch};
    if (persist && (patch.chats || patch.projects)) {
      try { localStorage.setItem(KEY + '.projects', JSON.stringify({projects:state.projects,chats:state.chats})); state = {...state,storageError:false}; }
      catch { state = {...state,storageError:true}; }
    }
    if (Object.keys(view).some(key => view[key] !== state[key])) view = viewOf(state);
    listeners.forEach(fn => fn());
  };
  const commit = patch => {
    const next = {...state,...patch};
    try {localStorage.setItem(KEY+'.projects',JSON.stringify({projects:next.projects,chats:next.chats}));}
    catch {publish({storageError:true});return false;}
    publish({...patch,storageError:false},false);
    return true;
  };
  const clearActive = {selected:null,projectId:null,projectView:false,busy:false,error:null,draft:''};
  const updateChat = (id,patch,extra={}) => {
    if (!state.chats.some(c=>c.id===id)) return false;
    return commit({chats:state.chats.map(c=>c.id===id?{...c,...patch}:c),...extra});
  };
  const store = {
    getSnapshot: () => state,
    getViewSnapshot: () => view,
    getDraft: () => state.draft,
    getStreamText: () => state.streamText,
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    presentNewRepliesWith(present, wantsSpeech, startSpeech) {
      const presenter = {present, wantsSpeech, startSpeech};
      replyPresenter = presenter;
      return () => {
        if (replyPresenter !== presenter) return;
        replyPresenter = null;
        if (state.pendingReply) publish({pendingReply:null}, false);
      };
    },
    draft: draft => publish({draft}),
    setSelection: selection => {
      if (!validSelection(selection) || state.busy) return;
      selection = normalizeSelection(selection);
      try { localStorage.setItem(KEY + '.selection', JSON.stringify({...selection,selectionVersion:SELECTION_VERSION})); } catch {}
      publish({selection, chats:state.chats.map(c => c.id === state.selected ? {...c, selection, selectionVersion:SELECTION_VERSION} : c)});
    },
    createProject: name => {
      name = name.trim().slice(0,80);
      if (!name) return null;
      const project = {id:crypto.randomUUID(),name};
      controller?.abort(); controller = null;
      publish({projects:[...state.projects,project],expandedProjects:[...state.expandedProjects,project.id],projectId:project.id,projectView:true,selected:null,busy:false,error:null,draft:''});
      return project.id;
    },
    renameProject: (id,name) => {
      name=name.trim().slice(0,80);
      return !!name && state.projects.some(p=>p.id===id) && commit({projects:state.projects.map(p=>p.id===id?{...p,name}:p)});
    },
    renameChat: (id,title) => !!title.trim() && updateChat(id,{title:title.trim().slice(0,80)}),
    pinChat: (id,pinned) => updateChat(id,{pinned:!!pinned}),
    archiveChat: (id,archived) => {
      const active=archived && state.selected===id;
      const result=updateChat(id,{archived:!!archived},active?clearActive:{});
      if(result && active){controller?.abort();controller=null;}
      return result;
    },
    deleteChat: id => {
      if(!state.chats.some(c=>c.id===id)) return false;
      const active=state.selected===id;
      const result=commit({chats:state.chats.filter(c=>c.id!==id),...(active?clearActive:{})});
      if(result && active){controller?.abort();controller=null;}
      return result;
    },
    moveChat: (id,projectId) => {
      if(projectId!==null && !state.projects.some(p=>p.id===projectId)) return false;
      return updateChat(id,{projectId},{...(state.selected===id?{projectId}:{}),
        expandedProjects:projectId?[...new Set([...state.expandedProjects,projectId])]:state.expandedProjects});
    },
    forkChat: (id,title) => {
      const source=state.chats.find(c=>c.id===id);
      if(!source) return false;
      const chat={...source,id:crypto.randomUUID(),title:title.slice(0,80),archived:false,pinned:false,
        messages:source.messages.map(m=>({...m}))};
      if(!commit({chats:[chat,...state.chats]})) return false;
      store.select(chat.id);return true;
    },
    reorderProject: (id,beforeId) => {
      if(id===beforeId || !state.projects.some(p=>p.id===beforeId)) return false;
      const project=state.projects.find(p=>p.id===id);if(!project) return false;
      const projects=state.projects.filter(p=>p.id!==id);projects.splice(projects.findIndex(p=>p.id===beforeId),0,project);
      return commit({projects});
    },
    openProject: projectId => {
      if (!state.projects.some(p => p.id === projectId)) return;
      controller?.abort(); controller = null;
      publish({projectId,expandedProjects:[...new Set([...state.expandedProjects,projectId])],projectView:true,selected:null,busy:false,error:null,draft:''});
    },
    collapseProject: projectId => publish({expandedProjects:state.expandedProjects.filter(id=>id!==projectId)}),
    deleteProject: projectId => {
      if (!state.projects.some(p=>p.id===projectId)) return false;
      const projects = state.projects.filter(p=>p.id!==projectId);
      const chats = state.chats.filter(c=>c.projectId!==projectId);
      // Commit deletion before changing the UI, so a failed save cannot resurrect it on reload.
      try { localStorage.setItem(KEY + '.projects',JSON.stringify({projects,chats})); }
      catch { publish({storageError:true}); return false; }
      const active = state.projectId === projectId;
      if (active) { controller?.abort(); controller = null; }
      publish({projects,chats,storageError:false,expandedProjects:state.expandedProjects.filter(id=>id!==projectId),
        ...(active ? {projectId:null,projectView:false,selected:null,busy:false,error:null,draft:''} : {})},false);
      return true;
    },
    newChat: (projectId = null) => {
      if (projectId !== null && !state.projects.some(p => p.id === projectId)) return;
      controller?.abort(); controller = null;
      publish({projectId,expandedProjects:projectId ? [...new Set([...state.expandedProjects,projectId])] : state.expandedProjects,projectView:false,selected:null,busy:false,error:null,draft:''});
    },
    select: selected => {
      const chat = state.chats.find(c => c.id === selected);
      if (!chat || chat.archived) return;
      controller?.abort(); controller = null;
      publish({selected,projectId:chat.projectId ?? null,expandedProjects:chat.projectId ? [...new Set([...state.expandedProjects,chat.projectId])] : state.expandedProjects,projectView:false,busy:false,error:null,draft:'',selection:normalizeSelection(chat.selection ?? state.selection)});
    },
    stop: () => { controller?.abort(); controller = null; publish({busy:false}); },
    async send() {
      const content = state.draft.trim();
      if (!content || state.busy || state.projectView) return;
      const previous = state.chats.find(c => c.id === state.selected);
      const chat = {...(previous ?? {id:crypto.randomUUID(), title:content.slice(0,36), projectId:state.projectId, messages:[]})};
      chat.selection = {...state.selection};
      chat.selectionVersion = SELECTION_VERSION;
      // Only reuse a known failed, unanswered turn. Identical questions after a
      // successful reply remain separate messages, including after a reload.
      const retryLast = chat.failedMessageIndex === chat.messages.length - 1
        && chat.messages.at(-1)?.role === 'user' && chat.messages.at(-1).content === content;
      chat.messages = retryLast ? [...chat.messages] : [...chat.messages, {role:'user',content}];
      delete chat.failedMessageIndex;
      let release;
      const pending = new AbortController(); controller = pending;
      const presenter = replyPresenter;
      const current = () => controller === pending && !pending.signal.aborted && state.selected === chat.id;
      let reply, receiveSpeech, closed = false, displayed = false;
      let waiting = false, buffered = '';
      const onDelta = text => {
        if (!current() || reply) return;
        buffered += text;
        if (waiting && presenter === replyPresenter && presenter.wantsSpeech()) return;
        waiting = false;
        publish({streamText:buffered}, false);
      };
      const display = () => {
        if (!current() || displayed || !reply) return;
        displayed = true;
        publish({
          chats:state.chats.map(c => c.id === chat.id ? {...c,messages:[...c.messages,reply]} : c),
          busy:false, pendingReply:!waiting && presenter && presenter === replyPresenter ? reply : null,
        });
        if (closed && controller === pending) controller = null;
      };
      let speechEnded = false;
      const onSpeech = packet => {
        if (!current() || !receiveSpeech || speechEnded) return;
        if (!packet.pcmHex) speechEnded = true;
        try { receiveSpeech(packet); } catch { display(); }
      };
      const onAnswer = result => {
        if (!current() || reply) return;
        reply = {role:'assistant',content:result.content};
        const followUp = typeof result.followUp === 'string' ? result.followUp.trim() : '';
        if (followUp) reply.followUp = followUp;
        // The visitor's single slot is held until the SSE response (including
        // optional speech) closes. Accept a follow-up now, but queue its POST.
        if (requestChat) finishing = new Promise(resolve => { release = resolve; });
        if (waiting && presenter === replyPresenter && presenter.wantsSpeech()) {
          // Keep the stop control active and the hint hidden until the first
          // sample plays. Muting, playback failure and timeout also release it.
          try { receiveSpeech = presenter.startSpeech(reply.content, display, pending.signal); }
          catch { display(); }
        }
        if (!receiveSpeech) display();
      };
      publish({chats:[chat,...state.chats.filter(c => c.id !== chat.id)],selected:chat.id,draft:'',busy:true,error:null});
      try {
        // Keep the most recent turns within the server's bounded text budget.
        const messages = []; let size = 0;
        for (const message of [...chat.messages].reverse().slice(0,24)) {
          if (size + message.content.length > 50000) break;
          messages.unshift({role:message.role,content:message.content}); size += message.content.length;
        }
        let result;
        if (finishing) {
          await finishing;
          if (!current()) return;
        }
        const speech = presenter && presenter === replyPresenter && presenter.wantsSpeech?.();
        waiting = Boolean(speech && presenter.startSpeech);
        const payload = {messages,...chat.selection,stream:true,
          ...(speech ? {speech:true} : {}), ...(waiting ? {speechStream:true} : {})};
        const callbacks = {signal:pending.signal,onDelta,onAnswer,onSpeech};
        if (requestChat) {
          result = await requestChat({...payload,...callbacks});
        } else {
          const response = await fetch('/api/personal-chat', {method:'POST',credentials:'same-origin',
            headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:pending.signal});
          result = await readChatResponse(response, callbacks);
          if (!response.ok) throw new Error(result.error ?? 'unavailable');
        }
        if (typeof result?.content !== 'string') throw new Error(result?.error ?? 'unavailable');
        if (!current()) return;
        onAnswer(result);
        if (receiveSpeech) {
          onSpeech(result.speech ?? {missing:true});
          return;
        }
        if (presenter && presenter === replyPresenter && state.pendingReply === reply) {
          const started = () => { if (state.pendingReply === reply) publish({pendingReply:null}, false); };
          try { presenter.present(reply.content, started, result.speech); } catch { started(); }
        }
      } catch (error) {
        if (!current()) return;
        if (reply) {
          onSpeech({error:'voice-unavailable'});
          if (!receiveSpeech) publish({pendingReply:null}, false);
          return;
        }
        publish({chats:state.chats.map(c => c.id === chat.id ? {...c,failedMessageIndex:chat.messages.length - 1} : c),
          busy:false,error:error.name === 'AbortError' ? null : error.message,draft:state.draft || content});
      } finally {
        if (release) { finishing = null; release(); }
        closed = true;
        if (controller === pending && (!receiveSpeech || displayed)) controller = null;
      }
    },
    dispose: () => { controller?.abort(); controller = null; listeners.clear(); },
  };
  return store;
}
