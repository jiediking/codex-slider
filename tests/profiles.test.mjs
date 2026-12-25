import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Store, makeDefaults, normalizeCatalog, validatePresets} from '../src/core.mjs';
import {Controller} from '../src/controller.mjs';
import {createServer} from '../src/server.mjs';

const model = (model, efforts, isDefault = false) => ({model, isDefault,
  supportedReasoningEfforts: efforts.map(reasoningEffort => ({reasoningEffort}))});
const catalog = normalizeCatalog({data: [model('small', ['low']), model('main', ['low','medium','high','max'], true)]});
const defaults = ['medium','high','max'].map(reasoning_effort => ({model:'main', reasoning_effort}));
const draft = [...defaults].reverse();

function setup(t, legacy) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slider-profiles-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = path.join(dir, 'settings.json');
  if (legacy) fs.writeFileSync(file, JSON.stringify(legacy));
  const open = () => {
    const store = new Store(dir);
    store.setCatalog(catalog);
    return store;
  };
  const store = open();
  const change = (action, fields = {}) => store.changeProfile({action, revision:store.revision, ...fields});
  return {open, store, file, change};
}

test('fresh install starts with Default and three distinct available pairs', t => {
  const {store} = setup(t);
  assert.deepEqual(store.snapshot().profiles.map(p => p.name), ['Default']);
  assert.deepEqual(store.presets, defaults);
  for (const data of [[model('x',['low','medium','high','xhigh'])],
    [model('x',['medium']),model('y',['low','high'])]]) {
    const limited = normalizeCatalog({data});
    assert.equal(validatePresets(makeDefaults(limited), limited).length, 3);
  }
});

test('v1 migrates on write, retaining unavailable presets, order and global consent', t => {
  const legacy = {schemaVersion:1, presets:[...draft,{model:'gone',reasoning_effort:'high'}], localDebugConsent:true};
  const {store, file, change, open} = setup(t, legacy);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), legacy);
  const original = store.snapshot().activeProfileId;
  change('create', {name:'Work'});
  assert.deepEqual(store.presets, defaults);
  assert.equal(open().consent, true);
  change('select', {id:original});
  assert.deepEqual(open().presets, legacy.presets);
  assert.equal(open().snapshot().activeProfileId, original);
});

test('create, save and select are atomic, including limits, validation and stale writes', t => {
  const {store, change, open, file} = setup(t);
  const initial = store.snapshot();
  change('create', {name:'  Review  ', presets:draft});
  const review = store.snapshot().activeProfileId;
  assert.equal(store.snapshot().profiles[1].name, 'Review');
  assert.deepEqual(store.presets, defaults);
  assert.throws(() => store.save(defaults, initial.revision), {code:'SETTINGS_CHANGED'});
  for (const name of ['review','  ','a'.repeat(49)]) assert.throws(() => change('create', {name}));
  assert.throws(() => change('rename', {name:'Default'}));
  change('rename', {name:'检查'});
  const before = fs.readFileSync(file);
  assert.throws(() => change('select', {id:'missing', presets:draft}));
  assert.throws(() => change('select', {id:initial.activeProfileId, presets:[]}));
  assert.deepEqual(fs.readFileSync(file), before);
  change('select', {id:initial.activeProfileId, presets:[...defaults, {model:'small',reasoning_effort:'low'}]});
  assert.deepEqual(store.presets, draft);
  change('select', {id:review});
  assert.equal(open().presets.length, 4);
  for (let i=2; i<6; i++) change('create', {name:'Profile '+i});
  assert.throws(() => change('create', {name:'Seventh', presets:draft}), {code:'PROFILE_LIMIT'});
  assert.equal(open().snapshot().profiles.length,6);
  assert.deepEqual(open().presets, defaults);
  store.save(draft,store.revision);
  change('rename',{name:'Last'});
  change('select',{id:review});
  const restored = open();
  restored.changeProfile({action:'delete',revision:restored.revision});
  assert.equal(restored.snapshot().profiles.find(p=>p.id===restored.snapshot().activeProfileId).name,'Last');
  assert.deepEqual(restored.presets,draft);
  while (restored.snapshot().profiles.length>1) restored.changeProfile({action:'delete',revision:restored.revision});
  assert.throws(()=>restored.changeProfile({action:'delete',revision:restored.revision}), {code:'LAST_PROFILE'});
  assert.equal(open().snapshot().profiles.length,1);
  assert.throws(()=>change('rename',{name:'Overwritten'}), {code:'SETTINGS_CHANGED'});
});

test('damaged profile data stays untouched', t => {
  const broken = {schemaVersion:2, profiles:[], recent:[]};
  const {store, change, file} = setup(t, broken);
  assert.ok(store.storageError);
  assert.throws(()=>change('create',{name:'Test'}), {code:'SETTINGS_DAMAGED'});
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), broken);
});

test('local editor API saves only the selected profile and never launches on switch', async t => {
  const {store,open} = setup(t);
  const launches = [];
  const bridge = {
    inspect:async()=>({found:true, compatible:true}), running:async()=>[],
    launch:async options=>{launches.push(options.presets);return {status:'applied'};}
  };
  const controller = new Controller(store,bridge,{fixtureCatalog:catalog});
  let state = await controller.refresh();
  const local = await createServer(controller);
  t.after(()=>local.close());
  const post = async (route, body, status = 200) => {
    const response = await fetch(local.origin+'/api/'+route,{method:'POST',
      headers:{'Content-Type':'application/json','X-Codex-Slider-Token':local.token},
      body:JSON.stringify({revision:state.revision,...body})});
    assert.equal(response.status,status);
    return response.json();
  };
  const first = state.activeProfileId;
  state = await post('profiles',{action:'create',name:'Coding'});
  const second = state.activeProfileId;
  state = await post('save',{presets:draft});
  state = await post('profiles',{action:'select',id:first});
  assert.deepEqual(state.presets,defaults);
  state = await post('profiles',{action:'select',id:second});
  assert.deepEqual(launches,[]);
  assert.deepEqual(open().presets,draft);
  await post('launch',{presets:state.presets,allowLocalDebug:true});
  assert.deepEqual(launches,[draft]);
  assert.equal(open().snapshot().profiles.length,2);
});
