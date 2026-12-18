const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');

test('Resume preserves the live frame, the shot lock and the active player', () => {
  const commands = [];
  const replies = [];
  let receive, frame;
  const sandbox = {
    window: { addEventListener: (_, fn) => { receive = fn; } },
    location: { origin: 'https://receiver.example' },
    document: {
      createElement: () => ({
        style: {}, dataset: {}, remove() {},
        contentWindow: { postMessage: data => commands.push(data) }
      }),
      body: { append: element => { frame = element; } }
    },
    setTimeout() {}
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/golf-cast.js'), 'utf8'), sandbox);
  const handle = sandbox.createGolfPreview({
    sendCustomMessage: (_, id, message) => replies.push({id, ...message})
  }, 'golf');
  let revision = 0;
  const send = (golfGame, extra = {}, sender = 'a') =>
    handle(sender, {golfGame, revision: ++revision, ...extra});
  const reply = (type, request, extra = {}) => receive({
    source: frame.contentWindow, origin: sandbox.location.origin,
    data: {source: 'swingclub-golf', type, request, ...extra}
  });

  send('resume');
  assert.equal(replies.at(-1).type, 'idle');
  assert.equal(frame, undefined);
  send('start', {players: 4, theme: 'sunlit', hole: 1});
  const original = frame;
  assert.match(frame.src, /tv=1&theme=sunlit/);
  reply('ready');
  reply('state', commands.at(-1).request, {turnId: 7});
  send('shot', {turnId: 7, aimOffsetDeg: 2, shot: {club:'7i', power:0.72}});
  const shot = commands.at(-1);
  assert.equal(shot.aimOffsetDeg, 2);
  assert.equal(shot.turnId, 7);
  reply('started', shot.request);
  send('state');
  assert.equal(commands.at(-1), shot);
  send('resume', {}, 'b');
  assert.equal(original, frame);
  assert.equal(commands.at(-1).command,'resume');
  reply('snapshot', commands.at(-1).request, {hole:4, playerIdx:2, inFlight:true});
  assert.equal(replies.at(-1).id, 'b');
  assert.equal(replies.at(-1).hole, 4);
  send('shot', {shot: {power:0.8}}, 'b');
  assert.equal(replies.at(-1).type, 'busy');
  reply('complete', shot.request, {turnId: 8, playerIdx: 3});
  assert.equal(replies.at(-1).id,'b');
  assert.equal(replies.at(-1).playerIdx, 3);
  send('close', {}, 'b');
  send('resume', {}, 'b');
  assert.equal(replies.at(-1).type, 'idle');
});
