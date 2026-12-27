import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import WebSocket from '../../../deploy/node_modules/ws/index.js';
import { createServer } from '../../../deploy/server.mjs';

function waitForJson(ws) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WS timeout')), 4000);
    ws.once('message', data => {
      clearTimeout(timer);
      resolve(JSON.parse(String(data)));
    });
  });
}

test('Static server enforces MIME, caching, security headers, and 404 isolation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sofa-open-test-'));
  fs.mkdirSync(path.join(dir, 'assets', 'trees'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'controller'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>Receiver</h1>');
  fs.writeFileSync(path.join(dir, 'play.html'), '<h1>Play</h1>');
  fs.writeFileSync(path.join(dir, 'start.html'), '<h1>Start</h1>');
  fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ sha: 'abc123' }));
  fs.writeFileSync(path.join(dir, 'assets', 'play-AbCdEf12.js'), 'console.log(1);');
  fs.writeFileSync(path.join(dir, 'assets', 'trees', 'PineTree_1.glb'), 'glTF');
  fs.writeFileSync(path.join(dir, 'abendrunde.m4a'), 'ftypM4A ');
  fs.writeFileSync(path.join(dir, 'controller', 'index.html'), '<h1>Controller</h1>');
  fs.writeFileSync(path.join(dir, 'course-editor.html'), '<h1>Hidden</h1>');

  const { server } = createServer({ publicDir: dir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const idx = await fetch(`${base}/`);
    assert.equal(idx.status, 200);
    assert.match(idx.headers.get('content-type') || '', /text\/html/);
    assert.equal(idx.headers.get('cache-control'), 'no-cache');
    assert.equal(idx.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(idx.headers.get('x-content-type-options'), 'nosniff');

    const startRes = await fetch(`${base}/start.html`);
    assert.equal(startRes.status, 200);
    assert.equal(startRes.headers.get('cache-control'), 'no-cache');

    const ctrlRedirect = await fetch(`${base}/controller`, { redirect: 'manual' });
    assert.equal(ctrlRedirect.status, 302);
    assert.equal(ctrlRedirect.headers.get('location'), '/controller/');

    const ctrlRes = await fetch(`${base}/controller/`);
    assert.equal(ctrlRes.status, 200);
    assert.match(ctrlRes.headers.get('content-type') || '', /text\/html/);

    const ver = await fetch(`${base}/version.json`);
    assert.equal(ver.status, 200);
    assert.equal(ver.headers.get('cache-control'), 'no-store');
    assert.equal((await ver.json()).sha, 'abc123');

    const js = await fetch(`${base}/assets/play-AbCdEf12.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type') || '', /javascript/);
    assert.match(js.headers.get('cache-control') || '', /immutable/);

    const glb = await fetch(`${base}/assets/trees/PineTree_1.glb`);
    assert.equal(glb.status, 200);
    assert.equal(glb.headers.get('content-type'), 'model/gltf-binary');
    assert.equal(glb.headers.get('cache-control'), 'no-cache');
    const glbEtag = glb.headers.get('etag');
    assert.ok(glbEtag, 'expected ETag on .glb response');
    assert.ok(glb.headers.get('last-modified'), 'expected Last-Modified on .glb response');

    const glb304 = await fetch(`${base}/assets/trees/PineTree_1.glb`, {
      headers: { 'If-None-Match': glbEtag },
    });
    assert.equal(glb304.status, 304);
    assert.equal((await glb304.text()).length, 0);

    const glbWeak304 = await fetch(`${base}/assets/trees/PineTree_1.glb`, {
      headers: { 'If-None-Match': `W/${glbEtag}` },
    });
    assert.equal(glbWeak304.status, 304);

    const glbIms304 = await fetch(`${base}/assets/trees/PineTree_1.glb`, {
      headers: { 'If-Modified-Since': glb.headers.get('last-modified') },
    });
    assert.equal(glbIms304.status, 304);

    const m4a = await fetch(`${base}/abendrunde.m4a`);
    assert.equal(m4a.status, 200);
    assert.equal(m4a.headers.get('content-type'), 'audio/mp4');
    assert.ok(m4a.headers.get('etag'), 'expected ETag on .m4a response');

    assert.equal(ver.headers.get('etag'), null, 'no-store response should omit ETag');

    assert.equal((await fetch(`${base}/course-editor.html`)).status, 404);
    assert.equal((await fetch(`${base}/avatar-editor.html`)).status, 404);
    assert.equal((await fetch(`${base}/__dev/save-course`, { method: 'POST' })).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('WebSocket relay pairs host and controller, forwards messages, and notifies on disconnect', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sofa-open-ws-'));
  const { server } = createServer({ publicDir: dir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const host = new WebSocket(wsUrl);
  const badCtrl = new WebSocket(wsUrl);
  const ctrl = new WebSocket(wsUrl);

  try {
    await Promise.all([
      new Promise(r => host.once('open', r)),
      new Promise(r => badCtrl.once('open', r)),
      new Promise(r => ctrl.once('open', r)),
    ]);

    const roomPromise = waitForJson(host);
    host.send(JSON.stringify({ type: 'createRoom' }));
    const created = await roomPromise;
    assert.equal(created.type, 'roomCreated');
    assert.match(created.code, /^\d{4}$/);
    assert.match(created.url, new RegExp(`/controller/\\?room=${created.code}$`));
    assert.match(created.qrSvg, /<svg/);

    const errPromise = waitForJson(badCtrl);
    badCtrl.send(JSON.stringify({ type: 'join', code: '0000' }));
    const badRes = await errPromise;
    assert.equal(badRes.type, 'error');

    const peerPromise = waitForJson(host);
    const joinPromise = waitForJson(ctrl);
    ctrl.send(JSON.stringify({ type: 'join', code: created.code }));
    const [joined, peer] = await Promise.all([joinPromise, peerPromise]);
    assert.equal(joined.type, 'joined');
    assert.equal(joined.code, created.code);
    assert.equal(peer.type, 'peerJoined');
    assert.equal(peer.senderId, joined.senderId);

    const hostMsgPromise = waitForJson(host);
    ctrl.send(JSON.stringify({ type: 'message', payload: { golfGame: 'resume', revision: 1 } }));
    const hostMsg = await hostMsgPromise;
    assert.equal(hostMsg.type, 'message');
    assert.equal(hostMsg.senderId, joined.senderId);
    assert.deepEqual(hostMsg.payload, { golfGame: 'resume', revision: 1 });

    const ctrlReplyPromise = waitForJson(ctrl);
    host.send(
      JSON.stringify({
        type: 'reply',
        senderId: hostMsg.senderId,
        payload: { golfGame: 1, type: 'idle' },
      }),
    );
    const ctrlReply = await ctrlReplyPromise;
    assert.equal(ctrlReply.type, 'message');
    assert.deepEqual(ctrlReply.payload, { golfGame: 1, type: 'idle' });

    const disconnectPromise = waitForJson(ctrl);
    host.close();
    const disconnectMsg = await disconnectPromise;
    assert.equal(disconnectMsg.type, 'hostDisconnected');
  } finally {
    badCtrl.terminate();
    ctrl.terminate();
    host.terminate();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
