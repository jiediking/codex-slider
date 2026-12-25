import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {randomUUID, webcrypto} from 'node:crypto';
import {setImmediate} from 'node:timers/promises';
import {normalizeCatalog, presetErrors, Store} from '../src/core.mjs';
import {nativePresetAction} from '../src/native_hook.mjs';

// Exercise the shipped editor's actual change/click handlers without a browser,
// user settings, account, or Codex launch. The catalog mirrors model/list shape.
const catalog = normalizeCatalog({data: [
  {model: 'gpt-6.1-sol', supportedReasoningEfforts: [{reasoningEffort: 'high'}, {reasoningEffort: 'xhigh'}], defaultReasoningEffort: 'high'},
  {model: 'gpt-6.2-sol', supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'].map(reasoningEffort => ({reasoningEffort})), defaultReasoningEffort: 'low'},
  {model: 'limited-model', supportedReasoningEfforts: [{reasoningEffort: 'low'}], defaultReasoningEffort: 'low'},
]});
const presets = [
  {model: 'gpt-6.1-sol', reasoning_effort: 'high'},
  {model: 'gpt-6.1-sol', reasoning_effort: 'xhigh'},
  {model: 'gpt-6.2-sol', reasoning_effort: 'max'},
];

async function editor({desktop = false, respond} = {}) {
  const handlers = new Map();
  const requests = [];
  const timers = new Map();
  const hostMessages = [];
  let timerId = 0;
  const root = {innerHTML: '', addEventListener: (name, fn) => handlers.set(name, fn)};
  const server = {presets, catalog, profiles:[{id:'default',name:'Default'}], activeProfileId:'default',
    profileLimit:6, defaultPresets:presets, saved: true, consent: true, revision: 'synthetic-revision', account: 'ready',
    app: {found: true, compatible: true, running: false}, busy: false};
  const context = {
    document: {getElementById: () => root, querySelector: () => ({content: 'a'.repeat(64)}),
      documentElement: {classList: {add() {}}}},
    window: {__CODEX_SLIDER_DESKTOP__: desktop, addEventListener() {},
      webkit: {messageHandlers:{sliderHost:{postMessage: message => hostMessages.push(message.type)}}}},
    crypto: webcrypto,
    setTimeout: (fn, delay) => {timers.set(++timerId, {fn, delay});return timerId;},
    clearTimeout: id => timers.delete(id), AbortSignal,
    fetch: async (route, options) => {
      const body = options.body ? JSON.parse(options.body) : undefined;
      requests.push({route, body});
      if (respond) return {ok:true, json: async () => await respond(route, body, server)};
      if (route === '/api/launch') {
        assert.deepEqual(presetErrors(body.presets, catalog), []);
        const client = {loadingStatus: 'Ready', $emt() {}, getDynamicConfig() {
          return {value: {presets: [presets]}, get: () => [presets]};
        }};
        const adapter = {__STATSIG__: {instances: {synthetic: client}}};
        const applied = vm.runInNewContext(`(${nativePresetAction.toString()})(${JSON.stringify({presets: [body.presets]})})`, adapter);
        assert.equal(applied.installed, true);
        assert.equal(applied.readBackVerified, true);
        assert.equal(applied.consumerVerified, false);
        assert.deepEqual(JSON.parse(JSON.stringify(client.getDynamicConfig().value.presets)), [body.presets]);
        return {ok: true, json: async () => ({result: {status: 'needs-quit'}, state: {...server, presets: body.presets}})};
      }
      assert.equal(route, '/api/state');
      return {ok: true, json: async () => server};
    },
  };
  vm.runInNewContext(fs.readFileSync(new URL('../web/app.js', import.meta.url), 'utf8'), context);
  await setImmediate();
  const change = (index, field, value) => handlers.get('change')({target: {dataset: {index: String(index), field}, value}});
  const selectedEffort = index => {
    const select = root.innerHTML.match(new RegExp(`<select[^>]*data-field="effort"[^>]*data-index="${index}"[^>]*>([\\s\\S]*?)</select>`));
    assert(select, 'Reasoning selector should exist');
    return select[1].match(/<option value="([^"]+)" selected>/)?.[1];
  };
  const click = action => handlers.get('click')({target: {closest: () => ({dataset: {action}, disabled: false})}, detail: 0});
  const launch = () => click('launch');
  const select = value => handlers.get('change')({target:{dataset:{control:'profile'}, value}});
  const name = value => handlers.get('input')({target:{dataset:{control:'profile-name'}, value}});
  const tick = async () => {
    const next = [...timers].sort((a,b) => a[1].delay - b[1].delay)[0];
    assert(next, 'An editor timer should be scheduled');
    timers.delete(next[0]);
    await next[1].fn();
    return next[1].delay;
  };
  return {root, requests, change, selectedEffort, launch, tick, hostMessages, click, select, name,
    requestClose: () => context.window.codexSliderDesktop.requestClose()};
}

test('upgrading existing High and Extra high presets to 6.2 preserves both efforts and submits distinct pairs', async () => {
  const ui = await editor();
  ui.change(0, 'model', 'gpt-6.2-sol');
  ui.change(1, 'model', 'gpt-6.2-sol');
  assert.equal(ui.selectedEffort(0), 'high');
  assert.equal(ui.selectedEffort(1), 'xhigh');
  assert(!/<button[^>]*data-action="launch" disabled/.test(ui.root.innerHTML));
  await ui.launch();
  assert.deepEqual(ui.requests.find(r => r.route === '/api/launch').body.presets, [
    {model: 'gpt-6.2-sol', reasoning_effort: 'high'},
    {model: 'gpt-6.2-sol', reasoning_effort: 'xhigh'},
    presets[2],
  ]);
});

test('switching to a model without the previous effort uses its supported default', async () => {
  const ui = await editor();
  ui.change(0, 'model', 'limited-model');
  assert.equal(ui.selectedEffort(0), 'low');
  await ui.launch();
  assert.deepEqual(ui.requests.find(r => r.route === '/api/launch').body.presets[0], {model: 'limited-model', reasoning_effort: 'low'});
});

test('explicit duplicate model/effort choices still disable launch', async () => {
  const ui = await editor();
  ui.change(0, 'model', 'gpt-6.2-sol');
  ui.change(1, 'model', 'gpt-6.2-sol');
  ui.change(0, 'effort', 'high');
  ui.change(1, 'effort', 'high');
  assert(/<button[^>]*data-action="launch" disabled/.test(ui.root.innerHTML));
  assert(ui.root.innerHTML.includes('each model and effort pair must be unique'));
});

const pending = {status:'verification-pending', configurationApplied:true, readBackVerified:true, presets};
const verified = {status:'consumer-verified', applied:true, consumerVerified:true, uiVerified:true,
  consumerEvidence:{source:'committed-slider-picker'}, presets};
const launchState = (base, id, result) => ({...base,
  app:{...base.app, running:true, consumerVerified:result.consumerVerified === true},
  lastLaunch:result, launchAttempt:{id, status:'finished'}});

test('a transient startup connection failure retries promptly and clears only its warning', async () => {
  let first = true;
  const ui = await editor({respond:async (_route, _body, server) => {
    if (first) {first = false; throw new Error('Connection delayed');}
    return server;
  }});
  assert(ui.root.innerHTML.includes('The local tool is no longer available'));
  assert(await ui.tick() <= 1500);
  assert(ui.root.innerHTML.includes('Launch Codex'));
  assert(!ui.root.innerHTML.includes('The local tool is no longer available'));
});

test('the editor shows the initial models promptly and uses one request per observation', async () => {
  let id, loading = true, checks = 0;
  const ui = await editor({desktop:true, respond:async (route, body, server) => {
    if (route === '/api/state') return loading ? {...server, account:'loading', busy:true, catalog:null} : server;
    if (route === '/api/launch') {
      id = body.launchId;
      return {state:launchState(server,id,pending), result:pending};
    }
    if (route === '/api/close') return {closed:true};
    assert.equal(route, '/api/verification/check');
    const result = ++checks === 1 ? {...pending, verificationReason:'waiting-for-stable-render'} : verified;
    return {state:launchState(server,id,result), result};
  }});
  loading = false;
  assert(await ui.tick() <= 300);
  await ui.launch();
  assert.equal(await ui.tick(), 0);
  assert.deepEqual(ui.hostMessages, ['ready']);
  const delay = await ui.tick();
  assert(delay >= 1000 && delay < 1200);
  assert(ui.root.innerHTML.includes('Your slider is ready'));
  assert(await ui.tick() <= 300);
  assert.deepEqual(ui.hostMessages, ['ready','closed']);
  assert.deepEqual(ui.requests.slice(2).map(r => r.route),
    ['/api/launch','/api/verification/check','/api/verification/check','/api/close']);
});

test('closing during verification waits for the response and sends a single close', async () => {
  let id, finish, snapshot;
  const ui = await editor({desktop:true, respond:async (route, body, server) => {
    if (route === '/api/state') return snapshot ?? server;
    if (route === '/api/launch') {
      id = body.launchId;
      snapshot = launchState(server,id,pending);
      return {state:snapshot, result:pending};
    }
    if (route === '/api/verification/check') return new Promise(resolve => {
      finish = () => resolve({state:launchState(server,id,verified), result:verified});
    });
    assert.equal(route, '/api/close');
    return {closed:true};
  }});
  await ui.launch();
  const checking = ui.tick();
  await setImmediate();
  ui.requestClose();
  ui.requestClose();
  assert.equal(ui.requests.filter(r => r.route === '/api/close').length, 0);
  finish();
  await checking;
  await setImmediate();
  assert.equal(ui.requests.filter(r => r.route === '/api/close').length, 1);
  assert.deepEqual(ui.hostMessages, ['ready','closed']);
});

test('a timed-out launch resumes verification without sending another launch and closes after success', async () => {
  let snapshot, id;
  const ui = await editor({desktop:true, respond:async (route, body, server) => {
    if (route === '/api/state') return snapshot ?? server;
    if (route === '/api/launch') {
      id = body.launchId;
      snapshot = {...server, busy:true, launchAttempt:{id, status:'running'}};
      throw new DOMException('The operation timed out.','TimeoutError');
    }
    if (route === '/api/verification/check') {
      snapshot = launchState(server,id,verified);
      return {state:snapshot, result:verified};
    }
    assert.equal(route, '/api/close');
    return {closed:true};
  }});
  await ui.launch();
  assert.match(id, /^[0-9a-f]{32}$/);
  await ui.tick();
  assert(ui.root.innerHTML.includes('Opening Codex'));
  snapshot = launchState({...snapshot, busy:false},id,pending);
  await ui.tick();
  assert(ui.root.innerHTML.includes('Your slider is ready'));
  await ui.tick();
  assert.deepEqual(ui.hostMessages, ['ready','closed']);
  assert.equal(ui.requests.filter(request=>request.route === '/api/launch').length, 1);
});

test('launch recovery waits for its own result and displays a server-side failure', async () => {
  for (const otherLaunch of [true,false]) {
    let snapshot;
    const ui = await editor({desktop:true, respond:async (route,body,server) => {
      if (route === '/api/state') return snapshot ?? server;
      assert.equal(route, '/api/launch');
      snapshot = otherLaunch ? launchState(server,randomUUID(),verified) :
        {...server, launchAttempt:{id:body.launchId, status:'failed',
          error:{code:'APPLY_FAILED', message:'Could not apply presets.'}}};
      throw new DOMException('The operation timed out.', 'TimeoutError');
    }});
    await ui.launch();
    await ui.tick();
    assert(!ui.root.innerHTML.includes('Your slider is ready'));
    assert(ui.root.innerHTML.includes(otherLaunch ? 'could not be confirmed' : 'Could not apply presets.'));
    assert.deepEqual(ui.hostMessages,['ready']);
  }
});

test('a state request sent before launch recovery cannot end recovery with an old idle snapshot', async () => {
  let holdPoll = false, returnOldState, snapshot;
  const ui = await editor({desktop:true, respond:async (route,body,server) => {
    if (route === '/api/state') {
      if (!holdPoll) return snapshot ?? server;
      holdPoll = false;
      return new Promise(resolve => {returnOldState = () => resolve(server);});
    }
    assert.equal(route, '/api/launch');
    snapshot = {...server, busy:true, launchAttempt:{id:body.launchId,status:'running'}};
    throw new DOMException('The operation timed out.', 'TimeoutError');
  }});
  holdPoll = true;
  const oldPoll = ui.tick();
  await setImmediate();
  await ui.launch();
  returnOldState();
  await oldPoll;
  await ui.tick();
  assert(ui.root.innerHTML.includes('Opening Codex'));
  assert(!ui.root.innerHTML.includes('could not be confirmed'));
  assert.equal(ui.requests.filter(request=>request.route === '/api/launch').length, 1);
});

test('a close request during launch does not prevent the verified editor from closing', async () => {
  let resolveLaunch, id, snapshot;
  const ui = await editor({desktop:true, respond:async (route,body,server) => {
    if (route === '/api/state') return snapshot ?? server;
    if (route === '/api/launch') {
      id = body.launchId;
      snapshot = launchState(server,id,pending);
      return new Promise(resolve => {resolveLaunch = resolve;});
    }
    if (route === '/api/verification/check') {
      snapshot = launchState(server,id,verified);
      return {state:snapshot, result:verified};
    }
    assert.equal(route, '/api/close');
    return {closed:true};
  }});
  const opening = ui.launch();
  await setImmediate();
  ui.requestClose();
  assert(ui.root.innerHTML.includes('Please wait for the current operation to finish before closing.'));
  resolveLaunch({state:snapshot, result:pending});
  await opening;
  await ui.tick();
  assert(ui.root.innerHTML.includes('Your slider is ready'));
  assert(!ui.root.innerHTML.includes('Please wait for the current operation to finish before closing.'));
  await ui.tick();
  assert.deepEqual(ui.hostMessages,['ready','closed']);
});

async function profilesEditor(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slider-editor-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const store = new Store(dir);
  store.setCatalog(catalog);
  const ui = await editor({respond(route, body, server) {
    if (route === '/api/profiles') store.changeProfile(body);
    else if (route === '/api/save') store.save(body.presets, body.revision);
    else assert.ok(['/api/state','/api/compatibility/check'].includes(route));
    return {...server,...store.snapshot()};
  }});
  const create = async name => {
    await ui.click('profile-new');
    ui.name(name);
    await ui.click('profile-submit');
  };
  return {...ui, store, create};
}

test('profile toolbar protects the draft through rename, cancellation, creation and switching', async t => {
  const ui = await profilesEditor(t);
  const html = () => ui.root.innerHTML;
  assert.match(html(), /data-action="profile-delete"[^>]*disabled/);
  assert.doesNotMatch(html(), /Unsaved changes/);
  const original = ui.store.presets;
  await ui.click('add');
  await ui.click('profile-rename');
  ui.name('Docs <&>');
  await ui.click('profile-submit');
  assert.match(html(), /Unsaved changes to “Docs &lt;&amp;&gt;”/);
  assert.deepEqual(ui.store.presets, original);
  await ui.create('docs <&>');
  assert.match(html(), /already exists/);
  ui.name('Test');
  await ui.click('profile-submit');
  assert.match(html(), /Discard &amp; create/);
  await ui.click('profile-cancel');
  assert.match(html(), /4 presets/);
  await ui.create('Test');
  await ui.click('profile-submit');
  assert.deepEqual(ui.store.presets, original);
  const second = ui.store.snapshot().activeProfileId;
  await ui.select('default');
  assert.equal(ui.store.presets.length, 4);
  await ui.click('add');
  await ui.select(second);
  assert.match(html(), /Save &amp; switch/);
  await ui.click('profile-cancel');
  assert.equal(ui.store.snapshot().activeProfileId, 'default');
  await ui.select(second);
  await ui.click('profile-discard');
  assert.match(html(), /Discarded edits/);
  assert.equal(ui.store.snapshot().activeProfileId, second);
  await ui.select('default');
  assert.equal(ui.store.presets.length, 4);
  await ui.click('add');
  await ui.click('profile-save');
  assert.equal(ui.store.presets.length, 5);
  assert.equal(ui.requests.at(-1).route, '/api/save');
  assert.ok(!ui.requests.some(request => request.route === '/api/launch'));
});

test('at six only New is blocked, deleting restores the previous profile and enables New', async t => {
  const ui = await profilesEditor(t);
  for (let i = 1; i <= 5; i++) await ui.create('Work ' + i);
  assert.match(ui.root.innerHTML, /6 of 6 profiles/);
  assert.match(ui.root.innerHTML, /data-action="profile-new" disabled/);
  await ui.click('add');
  assert.match(ui.root.innerHTML, /data-action="profile-save">/);
  await ui.click('profile-delete');
  assert.match(ui.root.innerHTML, /and its unsaved changes.*switch to “Work 4”/);
  await ui.click('profile-submit');
  assert.match(ui.root.innerHTML, /Switched to “Work 4”/);
  assert.match(ui.root.innerHTML, /data-action="profile-new">/);
  assert.doesNotMatch(ui.root.innerHTML, /6 of 6 profiles/);
});

test('duplicate rows are identified and a rejected switch keeps the draft on its original profile', async t => {
  const ui = await profilesEditor(t);
  await ui.create('Second');
  ui.change(0, 'effort', 'xhigh');
  assert.equal(ui.root.innerHTML.match(/class="cs-reason"/g).length, 2);
  await ui.select('default');
  assert.match(ui.root.innerHTML, /data-action="profile-submit" disabled/);
  await ui.click('profile-cancel');
  ui.change(0, 'effort', 'high');
  await ui.click('add');
  await ui.select('default');
  fs.writeFileSync(ui.store.file, '{}');
  await ui.click('profile-submit');
  assert.match(ui.root.innerHTML, /changed outside/);
  await ui.click('profile-cancel');
  assert.match(ui.root.innerHTML, /Unsaved changes to “Second”/);
  assert.match(ui.root.innerHTML, /4 presets/);
});

test('a selection in another window cannot move this draft into the other profile', async t => {
  const ui = await profilesEditor(t);
  await ui.create('Local');
  await ui.click('add');
  ui.store.changeProfile({action:'select', id:'default', revision:ui.store.revision});
  await ui.tick();
  assert.match(ui.root.innerHTML, /changed in another window/);
  await ui.click('check-compatibility');
  assert.match(ui.root.innerHTML, /Unsaved changes to “Local”/);
  await ui.click('profile-save');
  assert.equal(ui.store.presets.length, 3);
  assert.match(ui.root.innerHTML, /changed in another window/);
});
