import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChatStore } from './src/chat-store.js';
import { CHAT_MODELS, CHAT_EFFORTS, DEFAULT_SELECTION } from './chat-options.mjs';

test('streaming and drafting leave navigation and the rest of the chat stable', async t => {
  storageFor(t);
  const response = Promise.withResolvers();
  let stream;
  const store = createChatStore({requestChat: callbacks => {
    stream = callbacks;
    return response.promise;
  }});
  t.after(() => store.dispose());
  store.draft('Question');
  const first = store.send();
  const view = store.getViewSnapshot();
  assert.equal(view.busy, true);
  const draft = 'My next question';
  store.draft(draft);
  for (const chunk of ['The ', 'first ', 'answer']) {
    stream.onDelta(chunk);
    assert.equal(store.getViewSnapshot(), view);
    assert.equal(store.getDraft(), draft);
  }
  assert.equal(store.getStreamText(), 'The first answer');
  const reply = {content: 'The first answer', followUp: 'How?'};
  stream.onAnswer(reply);
  const completed = store.getViewSnapshot();
  assert.notEqual(completed, view);
  assert.equal(completed.busy, false);
  assert.equal(completed.chats[0].messages.at(-1).followUp, 'How?');
  assert.equal(store.getStreamText(), '');
  assert.equal(store.getDraft(), draft);
  response.resolve(reply);
  await first;
  assert.equal(store.getViewSnapshot(), completed);
});

test('new replies persist immediately while playback readiness is tracked separately', async t => {
  storageFor(t);
  const store = createChatStore({requestChat: async () => ({content: 'Hello'})});
  const reveals = [];
  const detach = store.presentNewRepliesWith((text, reveal) => reveals.push(reveal));
  const audioReadyOnUpdate = [];
  store.subscribe(() => {
    const state = store.getSnapshot();
    const last = state.chats[0]?.messages.at(-1);
    if (last?.role === 'assistant') audioReadyOnUpdate.push(last !== state.pendingReply);
  });

  store.draft('First question');
  await store.send();
  assert.deepEqual(audioReadyOnUpdate, [false]);
  const restored = createChatStore();
  assert.equal(restored.getSnapshot().chats[0].messages.at(-1).content, 'Hello');
  assert.equal(restored.getSnapshot().pendingReply, null);
  restored.dispose();

  reveals[0]();
  assert.deepEqual(audioReadyOnUpdate, [false, true]);
  store.draft('Next question');
  await store.send();
  reveals[0]();
  assert.equal(store.getSnapshot().pendingReply, store.getSnapshot().chats[0].messages.at(-1));
  detach();
  assert.equal(store.getSnapshot().pendingReply, null);
  store.dispose();
});

test('a speaker requests audio only when enabled and never saves it to history', async t => {
  const storage = storageFor(t);
  const requests = [], playback = [];
  let enabled = true;
  const store = createChatStore({requestChat: async request => {
    requests.push(request);
    return {content:'Answer', ...(request.speech ? {speech:{audioHex:'fffb9064'}} : {})};
  }});
  t.after(() => store.dispose());
  const detach = store.presentNewRepliesWith((text, reveal, speech) => {
    playback.push(speech);
    reveal();
  }, () => enabled);
  store.draft('Hello');
  await store.send();
  enabled = false;
  store.draft('Muted');
  await store.send();
  detach();
  enabled = true;
  store.draft('No presenter');
  await store.send();
  assert.deepEqual(requests.map(request => request.speech), [true, undefined, undefined]);
  assert.deepEqual(playback, [{audioHex:'fffb9064'}, undefined]);
  assert.doesNotMatch(JSON.stringify([...storage.values(),store.getSnapshot(),requests]), /audioHex|fffb9064/);
});

test('a follow-up stays with its reply across reload and only enters history when sent by the user', async t => {
  storageFor(t);
  const content = 'I built a wearable prototype.';
  const followUp = 'How did you test it?';
  const user = {role:'user', content:'What did you build?'};
  let complete;
  let store = createChatStore({requestChat: () => new Promise(resolve => { complete = resolve; })});
  const spoken = [];
  store.presentNewRepliesWith(text => spoken.push(text));
  store.draft(user.content);
  const pending = store.send();
  store.draft('A question I am still typing');
  complete({content,followUp});
  await pending;
  const state = store.getSnapshot();
  assert.deepEqual(state.pendingReply, {role:'assistant',content,followUp});
  assert.equal(state.draft, 'A question I am still typing');
  assert.deepEqual(spoken, [content]);
  store.dispose();

  let nextMessages;
  store = createChatStore({requestChat: async ({messages}) => {
    nextMessages = messages;
    return {content:'With volunteers.'};
  }});
  t.after(() => store.dispose());
  store.select(state.selected);
  assert.equal(store.getSnapshot().chats[0].messages.at(-1).followUp, followUp);
  assert.equal(store.getSnapshot().draft, '');
  store.draft(followUp);
  await store.send();
  assert.deepEqual(nextMessages, [user,{role:'assistant',content},{role:'user',content:followUp}]);
  assert.deepEqual(store.getSnapshot().chats[0].messages.at(-1), {role:'assistant',content:'With volunteers.'});
});

test('model and effort survive reload, follow each conversation, and reach the request', async t => {
  const values = new Map();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{
    getItem:key=>values.get(key) ?? null,setItem:(key,value)=>values.set(key,value),
  }});
  t.after(()=>{ if(previousStorage) Object.defineProperty(globalThis,'localStorage',previousStorage); else delete globalThis.localStorage; });
  const requests=[];
  t.mock.method(globalThis,'fetch',async(_,options)=>{requests.push(JSON.parse(options.body));return Response.json({content:'ok'});});
  let store=createChatStore();
  const selection={model:'deepseek-flash',reasoningEffort:'high'};
  store.setSelection(selection); store.dispose();
  store=createChatStore();
  assert.deepEqual(store.getSnapshot().selection,selection);
  store.draft('first'); await store.send();
  const first=store.getSnapshot().selected;
  assert.equal(requests[0].model,selection.model);
  assert.equal(requests[0].reasoningEffort,selection.reasoningEffort);
  store.newChat(); store.setSelection({model:'deepseek-flash',reasoningEffort:'off'});
  store.draft('second'); await store.send();
  store.select(first);
  assert.deepEqual(store.getSnapshot().selection,selection);
  store.setSelection({model:'unknown',reasoningEffort:'high'});
  assert.deepEqual(store.getSnapshot().selection,selection);
  store.dispose();
});

function storageFor(t, seed = []) {
  const values = new Map(seed);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),
  }});
  t.after(()=>{if(previous) Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;});
  return values;
}

test('three failed manual retries keep one unanswered message, preserve earlier history, and succeed without duplicates', async t => {
  storageFor(t);
  const requests=[];
  let failures=0;
  const store=createChatStore({requestChat:async payload=>{
    requests.push(payload.messages);
    if(payload.messages.at(-1).content==='retry this' && failures++<3) throw new Error('timeout');
    return {content:'answer'};
  }});
  t.after(()=>store.dispose());
  store.draft('earlier question');await store.send();
  const earlier=[{role:'user',content:'earlier question'},{role:'assistant',content:'answer'}];
  store.draft('retry this');
  for(let attempt=0;attempt<3;attempt++) {
    await store.send();
    assert.deepEqual(requests.at(-1),[...earlier,{role:'user',content:'retry this'}]);
    const state=store.getSnapshot();
    assert.equal(state.busy,false);
    assert.equal(state.error,'timeout');
    assert.equal(state.draft,'retry this');
    assert.deepEqual(state.chats[0].messages,[...earlier,{role:'user',content:'retry this'}]);
  }
  await store.send();
  assert.equal(requests.length,5,'one explicit send is one request; failures do not auto-retry');
  assert.deepEqual(requests.at(-1),[...earlier,{role:'user',content:'retry this'}]);
  assert.deepEqual(store.getSnapshot().chats[0].messages,[...earlier,{role:'user',content:'retry this'},{role:'assistant',content:'answer'}]);
  assert.equal(store.getSnapshot().error,null);
  assert.equal(store.getSnapshot().draft,'');
  store.draft('retry this');await store.send();
  assert.deepEqual(requests.at(-1),[...earlier,{role:'user',content:'retry this'},{role:'assistant',content:'answer'},{role:'user',content:'retry this'}]);
});

test('failed retry identity survives reload while an edited follow-up stays a distinct message', async t => {
  const values=storageFor(t);
  let store=createChatStore({requestChat:async()=>{throw new Error('upstream-unreachable');}});
  store.draft('failed question');await store.send();
  const id=store.getSnapshot().selected;
  store.dispose();
  const requests=[];
  store=createChatStore({requestChat:async payload=>{requests.push(payload.messages);throw new Error('timeout');}});
  store.select(id);store.draft('failed question');await store.send();
  assert.deepEqual(requests[0],[{role:'user',content:'failed question'}]);
  store.draft('edited follow-up');await store.send();
  assert.deepEqual(requests[1],[{role:'user',content:'failed question'},{role:'user',content:'edited follow-up'}]);
  assert.deepEqual(JSON.parse(values.get('personal-ocean.chats.v1.projects')).chats[0].messages,requests[1]);
  store.dispose();
});

test('projects and independent chats retain their own membership across reloads and requests', async t => {
  storageFor(t);
  const requests=[];
  t.mock.method(globalThis,'fetch',async(_,options)=>{requests.push(JSON.parse(options.body));return Response.json({content:'reply'});});
  let store=createChatStore();
  assert.equal(store.createProject('  '),null);
  const project=store.createProject('Website');
  assert.equal(store.getSnapshot().projectView,true);
  store.newChat(project); store.draft('project first'); await store.send();
  const first=store.getSnapshot().selected;
  store.newChat(project); store.draft('project second'); await store.send();
  store.newChat();
  assert.equal(store.getSnapshot().projectId,null);
  store.draft('independent'); await store.send();
  const outside=store.getSnapshot().selected;
  assert.equal(store.getSnapshot().chats.filter(c=>c.projectId===project).length,2);
  assert.equal(store.getSnapshot().chats.find(c=>c.id===outside).projectId,null);
  assert.deepEqual(requests[1].messages,[{role:'user',content:'project second'}]);
  assert.equal(requests[1].projectId,undefined);
  assert.equal(requests[1].workspace,undefined);
  store.dispose(); store=createChatStore();
  assert.deepEqual(store.getSnapshot().projects,[{id:project,name:'Website'}]);
  store.select(first); assert.equal(store.getSnapshot().projectId,project);
  assert.equal(store.getSnapshot().projectView,false);
  store.openProject(project); assert.equal(store.getSnapshot().projectView,true);
  store.select(outside); assert.equal(store.getSnapshot().projectId,null);
  store.dispose();
});

test('migrates previous chats to Recent without dropping older conversations', async t => {
  const legacy=Array.from({length:35},(_,i)=>({id:String(i),title:'Old '+i,messages:[{role:'user',content:'hello'}]}));
  storageFor(t,[['personal-ocean.chats.v1',JSON.stringify(legacy)]]);
  let store=createChatStore();
  assert.equal(store.getSnapshot().chats.length,35);
  assert.ok(store.getSnapshot().chats.every(c=>c.projectId===null));
  store.createProject('New project'); store.dispose();
  store=createChatStore();
  assert.equal(store.getSnapshot().chats.length,35);
  assert.equal(store.getSnapshot().projects.length,1);
  store.dispose();
});

test('late replies cannot spill into a newly opened project or another conversation', async t => {
  storageFor(t);
  let resolve;
  t.mock.method(globalThis,'fetch',()=>new Promise(done=>{resolve=done;}));
  const store=createChatStore();
  store.draft('old request'); const pending=store.send();
  const project=store.createProject('Next project');
  resolve(Response.json({content:'late reply'})); await pending;
  assert.equal(store.getSnapshot().projectId,project);
  assert.equal(store.getSnapshot().projectView,true);
  assert.equal(store.getSnapshot().busy,false);
  assert.equal(store.getSnapshot().chats[0].messages.length,1);
  store.dispose();
});

test('deleting a project removes only its chats, survives reload, and ignores late replies', async t => {
  storageFor(t);
  const store=createChatStore();
  const project=store.createProject('Delete me');
  const other=store.createProject('Keep me');
  t.mock.method(globalThis,'fetch',async()=>Response.json({content:'saved'}));
  store.newChat(other);store.draft('other project');await store.send();
  store.newChat();store.draft('independent');await store.send();
  const outside=store.getSnapshot().selected;
  store.newChat(project);store.draft('pending');
  let resolve, signal;
  t.mock.method(globalThis,'fetch',(_,options)=>{signal=options.signal;return new Promise(done=>{resolve=done;});});
  const pending=store.send();
  assert.ok(store.getSnapshot().expandedProjects.includes(project));
  store.collapseProject(project);
  assert.ok(!store.getSnapshot().expandedProjects.includes(project));
  assert.equal(store.deleteProject(project),true);
  assert.equal(signal.aborted,true);
  assert.equal(store.getSnapshot().projectId,null);
  assert.equal(store.getSnapshot().selected,null);
  resolve(Response.json({content:'late'}));await pending;
  assert.equal(store.getSnapshot().chats.length,2);
  assert.ok(store.getSnapshot().chats.every(c=>c.projectId!==project));
  store.select(outside);
  store.deleteProject(other);
  assert.equal(store.getSnapshot().selected,outside);
  store.dispose();
  const reloaded=createChatStore();
  assert.equal(reloaded.getSnapshot().projects.length,0);
  assert.deepEqual(reloaded.getSnapshot().chats.map(c=>c.id),[outside]);
  reloaded.dispose();
});

test('failed deletion keeps the project and conversations intact', t => {
  storageFor(t);
  const store=createChatStore();
  const id=store.createProject('Keep on failure');
  t.mock.method(localStorage,'setItem',()=>{throw new Error('quota');});
  assert.equal(store.deleteProject(id),false);
  assert.equal(store.getSnapshot().projects.length,1);
  assert.equal(store.getSnapshot().projectId,id);
  assert.equal(store.getSnapshot().storageError,true);
  store.dispose();
});

test('management retains titles, pinning, membership, branches and archives after reload', async t => {
  storageFor(t);
  t.mock.method(globalThis,'fetch',async()=>Response.json({content:'answer'}));
  const store=createChatStore();
  const first=store.createProject('First'), second=store.createProject('Second');
  store.newChat(first);store.draft('hello');await store.send();
  const id=store.getSnapshot().selected;
  assert.equal(store.renameProject(first,'  Renamed project  '),true);
  assert.equal(store.renameProject(first,' '),false);
  assert.equal(store.renameChat(id,'Renamed chat'),true);
  store.pinChat(id,true);
  assert.equal(store.moveChat(id,'missing'),false);
  assert.equal(store.moveChat(id,second),true);
  assert.equal(store.getSnapshot().projectId,second);
  store.moveChat(id,null);
  assert.equal(store.getSnapshot().projectId,null);
  assert.equal(store.forkChat(id,'Branch'),true);
  const branch=store.getSnapshot().selected;
  assert.notEqual(branch,id);
  assert.deepEqual(store.getSnapshot().chats[0].messages,store.getSnapshot().chats[1].messages);
  store.draft('branch-only');await store.send();
  assert.equal(store.getSnapshot().chats.find(c=>c.id===id).messages.length,2);
  store.archiveChat(branch,true);
  assert.equal(store.getSnapshot().selected,null);
  store.select(branch);assert.equal(store.getSnapshot().selected,null);
  store.archiveChat(branch,false);store.select(branch);
  assert.equal(store.getSnapshot().selected,branch);
  store.archiveChat(branch,true);
  assert.equal(store.reorderProject(second,first),true);
  store.dispose();
  const restored=createChatStore();
  assert.deepEqual(restored.getSnapshot().projects.map(p=>p.name),['Second','Renamed project']);
  assert.equal(restored.getSnapshot().chats.find(c=>c.id===id).pinned,true);
  assert.equal(restored.getSnapshot().chats.find(c=>c.id===id).title,'Renamed chat');
  assert.equal(restored.getSnapshot().chats.find(c=>c.id===id).projectId,null);
  assert.equal(restored.getSnapshot().chats.find(c=>c.id===branch).archived,true);
  restored.deleteChat(branch);
  assert.deepEqual(restored.getSnapshot().chats.map(c=>c.id),[id]);
  restored.dispose();
});

test('management save failures preserve the current records', async t => {
  storageFor(t);
  t.mock.method(globalThis,'fetch',async()=>Response.json({content:'ok'}));
  const store=createChatStore();const id=store.createProject('Original');
  store.newChat(id);store.draft('original');await store.send();
  const chat=store.getSnapshot().selected;
  t.mock.method(localStorage,'setItem',()=>{throw new Error('quota');});
  for(const change of [()=>store.renameProject(id,'new'),()=>store.renameChat(chat,'new'),()=>store.pinChat(chat,true),()=>store.archiveChat(chat,true),()=>store.moveChat(chat,null),()=>store.deleteChat(chat),()=>store.forkChat(chat,'branch')]) assert.equal(change(),false);
  assert.equal(store.getSnapshot().projects[0].name,'Original');
  assert.equal(store.getSnapshot().chats[0].title,'original');
  assert.equal(store.getSnapshot().chats.length,1);
  assert.equal(store.getSnapshot().selected,chat);
  store.dispose();
});

test('archiving or deleting an active chat prevents a late response from reviving it', async t => {
  storageFor(t);
  for(const action of ['archiveChat','deleteChat']) {
    let resolve,signal;
    t.mock.method(globalThis,'fetch',(_,options)=>{signal=options.signal;return new Promise(done=>resolve=done);});
    const store=createChatStore();store.draft(action);const pending=store.send();
    const id=store.getSnapshot().selected;
    assert.equal(store[action](id,true),true);assert.equal(signal.aborted,true);
    resolve(Response.json({content:'late'}));await pending;
    assert.equal(store.getSnapshot().busy,false);assert.equal(store.getSnapshot().selected,null);
    const chat=store.getSnapshot().chats.find(c=>c.id===id);
    if(action==='deleteChat')assert.equal(chat,undefined);else assert.equal(chat.messages.length,1);
    store.dispose();
  }
});


test('migrates unversioned model choices to the default effort while preserving history', async t => {
  const values=storageFor(t);
  let payload;
  t.mock.method(globalThis,'fetch',async(_,options)=>{payload=JSON.parse(options.body);return Response.json({content:'ok'});});
  assert.deepEqual(CHAT_MODELS,[{id:'deepseek-flash',name:'Mingze-V1.0'}]);
  assert.deepEqual(CHAT_EFFORTS,['off','low','medium','high','max']);
  assert.deepEqual(DEFAULT_SELECTION,{model:'deepseek-flash',reasoningEffort:'medium'});
  for (const previousModel of ['deepseek-flash','deepseek-v4-flash','deepseek-v4-pro']) {
    for (const reasoningEffort of ['off','low','medium','high','max']) {
      const oldSelection={model:previousModel,reasoningEffort};
      const messages=[{role:'user',content:'saved history'}];
      values.clear();
      values.set('personal-ocean.chats.v1.selection',JSON.stringify(oldSelection));
      values.set('personal-ocean.chats.v1.projects',JSON.stringify({projects:[{id:'project',name:'Keep project'}],chats:[{id:'old',title:'Old',messages,selection:oldSelection,projectId:'project',pinned:true}]}));
      const store=createChatStore();
      assert.deepEqual(store.getSnapshot().selection,DEFAULT_SELECTION);
      store.select('old');
      assert.deepEqual(store.getSnapshot().chats[0].messages,messages);
      assert.equal(store.getSnapshot().chats[0].pinned,true);
      assert.equal(store.getSnapshot().projectId,'project');
      assert.deepEqual(store.getSnapshot().selection,DEFAULT_SELECTION);
      store.draft('continue');await store.send();
      assert.equal(payload.model,'deepseek-flash');assert.equal(payload.reasoningEffort,'medium');
      assert.equal(payload.selectionVersion,undefined);
      store.dispose();
      const restored=createChatStore();
      restored.select('old');
      assert.deepEqual(restored.getSnapshot().selection,DEFAULT_SELECTION);
      restored.dispose();
    }
  }
});

test('manual effort choices on the new model survive repeated reloads without reviving old conversation settings', async t => {
  const values=storageFor(t,[['personal-ocean.chats.v1.projects',JSON.stringify({projects:[],chats:[
    {id:'old',title:'Unopened old chat',messages:[],selection:{model:'deepseek-flash',reasoningEffort:'max'}},
    {id:'missing',title:'Old chat without settings',messages:[]},
  ]})]]);
  const calls=[];
  const requestChat=async payload=>{calls.push(payload);return {content:'mock reply'};};
  let store=createChatStore({requestChat});
  for(const reasoningEffort of ['low','medium','high','max','off']) {
    const selected={model:'deepseek-flash',reasoningEffort};
    store.newChat();store.setSelection(selected);
    store.draft('manual '+reasoningEffort);await store.send();
    const id=store.getSnapshot().selected;
    assert.equal(calls.at(-1).model,'deepseek-flash');
    assert.equal(calls.at(-1).reasoningEffort,reasoningEffort);
    assert.equal(calls.at(-1).selectionVersion,undefined);
    const persisted=JSON.parse(values.get('personal-ocean.chats.v1.selection'));
    assert.equal(persisted.selectionVersion,2);
    assert.equal(persisted.reasoningEffort,reasoningEffort);
    store.dispose();store=createChatStore({requestChat});
    assert.deepEqual(store.getSnapshot().selection,selected);
    store.select(id);assert.deepEqual(store.getSnapshot().selection,selected);
    store.select('old');assert.deepEqual(store.getSnapshot().selection,DEFAULT_SELECTION);
    store.select('missing');assert.deepEqual(store.getSnapshot().selection,DEFAULT_SELECTION);
    store.select(id);assert.deepEqual(store.getSnapshot().selection,selected);
  }
  store.dispose();
});

test('failed migration saves never mark stale preferences as approved current choices', t => {
  const oldSelection={model:'deepseek-flash',reasoningEffort:'max'};
  storageFor(t,[['personal-ocean.chats.v1.selection',JSON.stringify(oldSelection)],
    ['personal-ocean.chats.v1.projects',JSON.stringify({projects:[],chats:[{id:'old',title:'Old',messages:[],selection:oldSelection}]})]]);
  t.mock.method(localStorage,'setItem',()=>{throw new Error('quota');});
  let store=createChatStore();
  assert.deepEqual(store.getSnapshot().selection,DEFAULT_SELECTION);
  store.setSelection({model:'deepseek-flash',reasoningEffort:'high'});
  store.dispose();store=createChatStore();
  assert.deepEqual(store.getSnapshot().selection,DEFAULT_SELECTION);
  store.select('old');assert.deepEqual(store.getSnapshot().selection,DEFAULT_SELECTION);
  store.dispose();
});

for (const cancel of [false, true]) {
  test('an immediate follow-up waits for speech to release the visitor slot, cancel=' + cancel, async t => {
    storageFor(t);
    const ended = Promise.withResolvers();
    const requests = [], spoken = [];
    const store = createChatStore({requestChat: async ({messages,onAnswer}) => {
      requests.push(messages.at(-1).content);
      if (requests.length === 2) return {content:'Second'};
      onAnswer({content:'First',followUp:'When?'});
      await ended.promise;
      return {content:'First',speech:{audioHex:'0011'}};
    }});
    t.after(() => store.dispose());
    store.presentNewRepliesWith(text => spoken.push(text), () => true);
    store.draft('What?');
    const first = store.send();
    store.draft('When?');
    const next = store.send();
    assert.equal(store.getSnapshot().busy,true);
    assert.deepEqual(requests,['What?']);
    if (cancel) store.stop();
    ended.resolve();
    await Promise.all([first,next]);
    assert.deepEqual(requests,cancel ? ['What?'] : ['What?','When?']);
    assert.deepEqual(spoken,cancel ? [] : ['Second']);
    assert.equal(store.getSnapshot().busy,false);
  });
}
