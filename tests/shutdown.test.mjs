import assert from 'node:assert/strict';
import {EventEmitter, once} from 'node:events';
import http from 'node:http';
import {PassThrough} from 'node:stream';
import test from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {closeModelConnections, StdioClient} from '../src/rpc.mjs';
import {createServer} from '../src/server.mjs';

test('shutdown waits for model discovery that is already closing', async () => {
  const child = Object.assign(new EventEmitter(), {
    pid: 1, exitCode: null, signalCode: null, stdin: new PassThrough(), stdout: new PassThrough()
  });
  const client = new StdioClient('fake', [], {spawnProcess: () => child});
  const first = client.close();
  let finished = false;
  const shutdown = closeModelConnections().then(() => {finished = true;});
  await setImmediate();
  const premature = finished;
  child.exitCode = 0;
  child.emit('exit', 0, null);
  await Promise.all([first, shutdown]);
  assert.equal(premature, false);
});

test('shutdown drains the close reply and bounds a stalled request', {timeout: 3000}, async t => {
  let closed = 0;
  const local = await createServer({}, {onClose: () => {closed++;}});
  const headers = {'Content-Type': 'application/json', 'X-Codex-Slider-Token': local.token};
  const partial = http.request(local.origin + '/api/save', {method: 'POST', headers});
  partial.on('error', () => {}); // Expected when the server cuts off the unfinished body.
  t.after(() => {partial.destroy(); return local.close();});
  const started = once(local.server, 'request');
  partial.write('{');
  await started;
  const stopped = once(local.server, 'close');
  const response = await fetch(local.origin + '/api/close', {method: 'POST', headers, body: '{}'});
  assert.deepEqual(await response.json(), {closed: true});
  await stopped;
  await local.close();
  assert.equal(closed, 1);
});

test('concurrent shutdown calls wait for the same cleanup', async () => {
  let finished = false;
  const local = await createServer({}, {onClose: async () => {await setImmediate(); finished = true;}});
  const first = local.close();
  await local.close();
  assert.equal(finished, true);
  await first;
});
