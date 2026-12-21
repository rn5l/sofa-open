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
  send('start', {course: 'castrop', players: 8, roundLength: 18, music: true, playerColors: ['#abcdef'], playerHandicaps: [0, 54], theme: 'sunlit', hole: 1});
  assert.equal(replies.at(-1).type, 'loading');
  assert.equal(replies.at(-1).golfGame, revision);
  const original = frame;
  assert.match(frame.src, /tv=1&theme=sunlit/);
  reply('ready');
  assert.equal(commands.at(-1).players, 8);
  assert.equal(commands.at(-1).course, 'castrop');
  assert.equal(commands.at(-1).roundLength, 18);
  assert.equal(commands.at(-1).music, true);
  assert.equal(commands.at(-1).playerColors[0], '#abcdef');
  assert.equal(commands.at(-1).playerHandicaps[1], 54);
  reply('state', commands.at(-1).request, {turnId: 7});
  send('state', {turnId: 7, liveBackswing: 0.6, liveFaceDeg: -8, liveSideSpin: -0.4, practiceSwing: 'result', spinMode: 'bite'});
  assert.equal(commands.at(-1).command, 'state');
  assert.equal(commands.at(-1).practiceSwing, 'result');
  assert.equal(commands.at(-1).liveBackswing, 0.6);
  assert.equal(commands.at(-1).liveFaceDeg, -8);
  assert.equal(commands.at(-1).liveSideSpin, -0.4);
  assert.equal(commands.at(-1).spinMode, 'bite');
  send('shot', {turnId: 7, aimOffsetDeg: 2, shot: {club:'7i', power:0.72, spinMode:'roll'}});
  const shot = commands.at(-1);
  assert.equal(shot.aimOffsetDeg, 2);
  assert.equal(shot.turnId, 7);
  assert.equal(shot.shot.spinMode, 'roll');
  reply('started', shot.request);
  send('state');
  assert.equal(commands.at(-1), shot);
  send('music', {music: false});
  assert.equal(commands.at(-1).command, 'music');
  assert.equal(commands.at(-1).music, false);
  send('resume', {}, 'b');
  const resumeRev = revision;
  assert.equal(original, frame);
  assert.equal(commands.at(-1).command,'resume');
  reply('snapshot', commands.at(-1).request, {hole:4, playerIdx:2, inFlight:true});
  assert.equal(replies.at(-1).id, 'b');
  assert.equal(replies.at(-1).golfGame, resumeRev);
  assert.equal(replies.at(-1).hole, 4);
  send('shot', {shot: {power:0.8}}, 'b');
  assert.equal(replies.at(-1).type, 'busy');
  reply('complete', shot.request, {turnId: 8, playerIdx: 3});
  assert.equal(replies.at(-1).id,'b');
  assert.equal(replies.at(-1).playerIdx, 3);
  send('close', {}, 'b');
  send('resume', {}, 'b');
  assert.equal(replies.at(-1).type, 'idle');
  const checkpoint = {version: 1, course: 'dortmund', hole: 4};
  send('restore', {checkpoint}, 'c');
  assert.notEqual(frame, original);
  assert.equal(replies.at(-1).type, 'loading');
  reply('ready');
  assert.equal(commands.at(-1).command, 'start');
  assert.equal(commands.at(-1).checkpoint, checkpoint);
  reply('state', commands.at(-1).request, {turnId: 2, checkpoint});
  assert.equal(replies.at(-1).id, 'c');
  assert.equal(replies.at(-1).checkpoint, checkpoint);
});

test('Timeout after reconnect notifies the new sender and config change recreates frame', () => {
  const commands = [];
  const replies = [];
  const timeouts = [];
  let receive, frame;
  let frameCount = 0;
  const sandbox = {
    window: { addEventListener: (_, fn) => { receive = fn; } },
    location: { origin: 'https://receiver.example' },
    document: {
      createElement: () => {
        const current = {
          id: ++frameCount,
          style: {},
          dataset: {},
          removed: false,
          remove() { this.removed = true; },
          contentWindow: { postMessage: data => commands.push({ frameId: current.id, ...data }) }
        };
        return current;
      },
      body: { append: element => { frame = element; } }
    },
    setTimeout: fn => { timeouts.push(fn); }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/golf-cast.js'), 'utf8'), sandbox);
  const handle = sandbox.createGolfPreview({
    sendCustomMessage: (_, id, message) => replies.push({ id, ...message })
  }, 'golf');
  let revision = 0;
  const send = (golfGame, extra = {}, sender = 'a') =>
    handle(sender, { golfGame, revision: ++revision, ...extra });
  const reply = (type, request, extra = {}) => receive({
    source: frame.contentWindow, origin: sandbox.location.origin,
    data: { source: 'swingclub-golf', type, request, ...extra }
  });

  send('start', { players: 2, theme: 'sunlit', hole: 1 });
  const firstFrame = frame;
  reply('ready');
  reply('state', commands.at(-1).request, { turnId: 1 });

  send('shot', { turnId: 1, shot: { club: 'driver', power: 0.9 } }, 'a');
  const shotRev = revision;
  reply('started', commands.at(-1).request);

  // Reconnect from sender 'b' before shot finishes, then fire timeout
  send('resume', {}, 'b');
  timeouts.at(-1)();
  assert.equal(replies.at(-1).id, 'b');
  assert.equal(replies.at(-1).type, 'timeout');
  assert.equal(replies.at(-1).golfGame, shotRev);

  // Starting with changed bench flag recreates iframe and delivers fresh turn state
  send('start', { players: 1, theme: 'sunlit', hole: 2, bench: true }, 'b');
  assert.equal(firstFrame.removed, true);
  assert.notEqual(frame, firstFrame);
  assert.match(frame.src, /bench=1/);
  reply('ready');
  reply('state', commands.at(-1).request, { hole: 2, turnId: 1 });
  assert.equal(replies.at(-1).hole, 2);
  assert.equal(replies.at(-1).turnId, 1);

  // Passing quality and aa appends them to iframe query and recreates frame when changed
  const benchFrame = frame;
  send('start', { players: 1, theme: 'sunlit', hole: 2, bench: true, quality: 'high', aa: 1 }, 'b');
  assert.equal(benchFrame.removed, true);
  assert.notEqual(frame, benchFrame);
  assert.match(frame.src, /quality=high&aa=1/);

  const highAaFrame = frame;
  send('start', { players: 1, theme: 'sunlit', hole: 2, bench: true, quality: 'high', aa: 0 }, 'b');
  assert.equal(highAaFrame.removed, true);
  assert.notEqual(frame, highAaFrame);
  assert.match(frame.src, /quality=high&aa=0/);

  const mediumFrame = frame;
  send('start', { players: 1, theme: 'sunlit', hole: 2, bench: true, quality: 'medium', shadows: 'vsm' }, 'b');
  assert.equal(mediumFrame.removed, true);
  assert.notEqual(frame, mediumFrame);
  assert.match(frame.src, /shadows=vsm/);
  assert.match(frame.src, /quality=medium/);
  assert.match(frame.style.cssText, /opacity:0/);
  reply('ready');
  assert.notEqual(frame.style.opacity, '1');
  reply('state', commands.at(-1).request, { hole: 2, turnId: 1 });
  assert.equal(frame.style.opacity, '1');

  const lowFrame = frame;
  send('start', { players: 1, theme: 'sunlit', hole: 1, quality: 'low' }, 'b');
  assert.equal(lowFrame.removed, true);
  assert.notEqual(frame, lowFrame);
  assert.match(frame.src, /quality=low/);
  assert.match(frame.style.cssText, /opacity:0/);
});

test('Dual namespace routes replies, resumes, and timeouts on each sender namespace', () => {
  const receiverExports = { module: { exports: {} } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/receiver.js'), 'utf8'), receiverExports);
  const { channel, legacyChannel, channels } = receiverExports.module.exports;
  assert.equal(channel, 'urn:x-cast:us.ludewig.sofaopen.game');
  assert.equal(legacyChannel, 'urn:x-cast:com.swingclub.game');
  assert.deepEqual([...channels], [channel, legacyChannel]);

  const commands = [];
  const replies = [];
  const timeouts = [];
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
    setTimeout: fn => { timeouts.push(fn); }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/golf-cast.js'), 'utf8'), sandbox);
  const handle = sandbox.createGolfPreview({
    sendCustomMessage: (ns, id, message) => replies.push({ ns, id, ...message })
  }, channel);

  let revision = 0;
  const send = (ns, golfGame, extra = {}, sender = 'a') =>
    handle(sender, { golfGame, revision: ++revision, ...extra }, ns);
  const reply = (type, request, extra = {}) => receive({
    source: frame.contentWindow, origin: sandbox.location.origin,
    data: { source: 'swingclub-golf', type, request, ...extra }
  });

  // Idle resume on legacy namespace replies on legacy namespace
  send(legacyChannel, 'resume', {}, 'old');
  assert.equal(replies.at(-1).ns, legacyChannel);
  assert.equal(replies.at(-1).id, 'old');
  assert.equal(replies.at(-1).type, 'idle');

  // Start and shot on primary Sofa Open namespace reply on primary namespace
  send(channel, 'start', { players: 1, theme: 'sunlit', hole: 1 }, 'new');
  reply('ready');
  reply('state', commands.at(-1).request, { turnId: 1 });
  assert.equal(replies.at(-1).ns, channel);
  assert.equal(replies.at(-1).id, 'new');

  send(channel, 'shot', { turnId: 1, shot: { club: 'driver', power: 0.8 } }, 'new');
  const shotRev = revision;
  reply('started', commands.at(-1).request);
  assert.equal(replies.at(-1).ns, channel);

  // Reconnect from a legacy sender redirects the pending timeout to that sender's namespace
  send(legacyChannel, 'resume', {}, 'old2');
  reply('snapshot', commands.at(-1).request, { turnId: 1 });
  assert.equal(replies.at(-1).ns, legacyChannel);
  assert.equal(replies.at(-1).id, 'old2');

  timeouts.at(-1)();
  assert.equal(replies.at(-1).ns, legacyChannel);
  assert.equal(replies.at(-1).id, 'old2');
  assert.equal(replies.at(-1).type, 'timeout');
  assert.equal(replies.at(-1).golfGame, shotRev);
});


test('Address camera keeps the original view when clear and moves around a blocking tree', async () => {
  const { isAddressViewBlocked, resolveAddressCamera } = await import('../src/scene/AddressCamera.ts');
  const ball = { x: 0, y: 0.12, z: 0 };
  const avatar = { x: 0.8, y: 1.1, z: 0 };
  const desired = { x: 0.6, y: 3.1, z: -6.2 };
  const output = { x: 0, y: 0, z: 0 };
  const behind = { x: 0, z: 4, baseY: 0, height: 12, kind: 'broadleaf' };
  const blocking = { x: 0.7, z: -3.2, baseY: 0, height: 12, kind: 'broadleaf' };
  assert.equal(resolveAddressCamera(desired, ball, avatar, [behind], output, () => 0), false);
  assert.deepEqual(output, desired);
  assert.equal(isAddressViewBlocked(desired, avatar, [blocking]), true);
  assert.equal(resolveAddressCamera(desired, ball, avatar, [blocking], output, () => 0), true);
  assert.equal(isAddressViewBlocked(output, avatar, [blocking]), false);
  assert.equal(isAddressViewBlocked(output, ball, [blocking]), false);
  assert.notDeepEqual(output, desired);
});

test('Net Stableford uses stroke indices and completed holes only', () => {
  const { buildSync } = require('esbuild');
  const result = buildSync({
    entryPoints: [require.resolve('../src/ui/ScorecardView.ts')],
    bundle: true, platform: 'node', write: false
  });
  const mod = {exports: {}};
  vm.runInNewContext(result.outputFiles[0].text, {module: mod, require});
  const holes = [11, 15, 3, 17, 7, 5, 9, 13, 1].map((strokeIndex, i) => ({number: i + 1, strokeIndex, par: 4}));
  const points = (handicap, scores = Array(9).fill(4)) =>
    mod.exports.stableford({handicap, scores}, holes);
  assert.equal(mod.exports.stableford({handicap: 17, scores: Array(18).fill(4)}, holes.concat(holes)), 53);
  const castrop = require('../../../packages/golf-core/src/course/castrop.course.json').holes;
  for (let offset = 0; offset < 27; offset++) {
    assert.equal(mod.exports.holeLabel(castrop[offset]), 'ABC'[Math.floor(offset / 9)] + (offset % 9 + 1));
    const round = castrop.concat(castrop).slice(offset, offset + 18);
    for (let handicap = 0; handicap <= 18; handicap++) {
      assert.equal(mod.exports.stableford({handicap, scores: round.map(h => h.par)}, round), 36 + handicap);
    }
  }
  assert.equal(points(0), 18);
  assert.equal(points(18), 27);
  assert.equal(points(54), 45);
  assert.equal(points(3, [null, 10, 4]), 3);
  assert.equal(points(2, [null, 10, 4]), 2);
});

test('Round validation rejects mismatched courses, incomplete rosters and invalid ball data', () => {
  const { buildSync } = require('esbuild');
  const result = buildSync({
    entryPoints: [require.resolve('../src/roundSave.ts')],
    bundle: true, platform: 'node', write: false
  });
  const mod = {exports: {}};
  vm.runInNewContext(result.outputFiles[0].text, {module: mod});
  const tee = {ball: {pos: {x: 0, z: 0}}, strokes: 0, holedOut: false};
  const pin = {x: 0, z: 275};
  const penalized = {...tee, strokes: 2};
  assert.equal(mod.exports.nextPlayer([tee, tee], pin).bestIdx, 0);
  assert.equal(mod.exports.nextPlayer([penalized, tee], pin).bestIdx, 1);
  assert.equal(mod.exports.nextPlayer([penalized, {...tee, holedOut: true}], pin).bestIdx, 0);
  const valid = save => mod.exports.validSave(save, 'dortmund', 9);
  const ball = {x: 2, y: 1, z: 15, surface: 'green', strokes: 3, holed: true};
  const player = {name: 'Mia', handicap: 24, color: '#34d399', scores: [4, 3, ...Array(7).fill(null)]};
  const save = {version: 1, course: 'dortmund', hole: 2, tee: 'women', wind: 0.1, speed: 2,
    players: [player], balls: [ball]};
  assert.equal(valid(save), true);
  const castrop = require('../../../packages/golf-core/src/course/castrop.course.json').holes;
  for (const [start, par, last] of [[1,70,18],[10,71,27],[19,73,9]]) {
    const sequence = mod.exports.roundSequence(castrop, start, 18);
    assert.equal(sequence.reduce((sum,h) => sum + h.par, 0), par);
    assert.equal(sequence[17].number, last);
    const checkpoint = {...save, course: 'castrop', hole: sequence[9].number,
      roundStart: start, roundLength: 18, roundHole: 10,
      players: [{...player, scores: Array(18).fill(3)}]};
    assert.equal(mod.exports.validSave(checkpoint, 'castrop', 27), true);
  }
  for (let start = 1; start <= 27; start++) {
    const sequence = mod.exports.roundSequence(castrop, start, 18);
    assert.equal(sequence[0].number, start);
    const checkpoint = {...save, course: 'castrop', hole: (start + 16) % 27 + 1,
      roundStart: start, roundLength: 18, roundHole: 18,
      players: [{...player, scores: Array(18).fill(3)}]};
    assert.equal(mod.exports.validSave(checkpoint, 'castrop', 27), true);
  }
  const course = [1,2,3,4,5,6,7,8,9];
  for (const length of [3, 6, 9, 18]) {
    const sequence = mod.exports.roundSequence(course, 8, length);
    assert.deepEqual(Array.from(sequence), course.slice(7).concat(course, course).slice(0, length));
    const roundHole = length === 18 ? 10 : 2;
    const scores = Array(length).fill(4);
    scores[roundHole - 1] = 3;
    scores.fill(null, roundHole);
    const checkpoint = {...save, hole: sequence[roundHole - 1], roundStart: 8, roundLength: length,
      roundHole, players: [{...player, scores}]};
    assert.equal(valid(checkpoint), true);
    assert.equal(valid({...checkpoint, hole: 1}), false);
    assert.equal(valid({...checkpoint, roundLength: 12}), false);
  }
  for (const change of [{course: 'other'}, {version: 2}, {hole: 10}, {balls: []},
      {balls: [{...ball, x: Infinity}]}, {balls: [{...ball, strokes: 4}]},
      {players: [{...player, color: 'x'}]},
      {players: [{...player, tee: 'blue'}]}]) {
    assert.equal(valid({...save, ...change}), false);
  }
  assert.equal(valid({...save, players: [{...player, tee: 'men'}]}), true);
  assert.equal(valid({...save, players: [{...player, tee: 'women'}]}), true);
});

test('TourGolfer switches male/female meshes and keeps lower polo white on player colors', () => {
  const { buildSync } = require('esbuild');
  const result = buildSync({
    entryPoints: [require.resolve('../src/avatar/tour/TourGolfer.ts')],
    bundle: true, platform: 'node', write: false
  });
  const mod = { exports: {} };
  vm.runInNewContext(result.outputFiles[0].text, { module: mod, require });
  const baseConfig = {
    preset: 'tour',
    gender: 'male',
    heightScale: 1,
    headScale: 1,
    torsoWidth: 1,
    shoulderWidth: 1,
    armThickness: 1,
    stanceLeanDeg: 22,
    style: 'solid',
    shorts: false,
    colors: {
      shirt: '#30c4c4',
      panel: '#f7fbff',
      pants: '#334869',
      cap: '#ff7022',
      skin: '#ffc394',
      hair: '#412622',
      glove: '#fffaf4',
      shoes: '#fffaf4'
    }
  };
  for (const quality of ['high', 'medium', 'tv']) {
    const golfer = new mod.exports.TourGolfer(baseConfig, quality);
    assert.equal(golfer.legs.long.visible, true);
    assert.equal(golfer.legs.short.visible, false);
    assert.equal(golfer.legs.trousersTop.visible, true);
    assert.equal(golfer.legs.femaleTrousersTop.visible, false);
    assert.equal(golfer.legs.skirt.visible, false);
    assert.equal(golfer.legs.maleHead.visible, true);
    assert.equal(golfer.legs.femaleHead.visible, false);
    assert.equal(golfer.legs.maleTorso.visible, true);
    assert.equal(golfer.legs.femaleTorso.visible, false);
    assert.equal(golfer.legs.capGroup.visible, true);
    assert.equal(golfer.legs.visorGroup.visible, false);
    assert.equal(golfer.legs.hairCrownMale.visible, false);
    assert.equal(golfer.legs.hairCrownFemale.visible, false);

    golfer.configure({
      ...baseConfig,
      gender: 'female',
      headwear: 'none',
      skirt: false,
      colors: { ...baseConfig.colors, shirt: '#f472b6', cap: '#f472b6' }
    });
    assert.equal(golfer.legs.long.visible, true);
    assert.equal(golfer.legs.trousersTop.visible, false);
    assert.equal(golfer.legs.femaleTrousersTop.visible, true);
    assert.equal(golfer.legs.skirt.visible, false);
    assert.equal(golfer.legs.maleShirtWrap.visible, false);
    assert.equal(golfer.legs.femaleShirtWrap.visible, true);
    assert.equal(golfer.legs.maleHead.visible, false);
    assert.equal(golfer.legs.femaleHead.visible, true);
    assert.equal(golfer.legs.maleTorso.visible, false);
    assert.equal(golfer.legs.femaleTorso.visible, true);
    assert.equal(golfer.legs.capGroup.visible, false);
    assert.equal(golfer.legs.visorGroup.visible, false);
    assert.equal(golfer.legs.hairCrownFemale.visible, true);

    golfer.configure({
      ...baseConfig,
      gender: 'female',
      headwear: 'visor',
      colors: { ...baseConfig.colors, shirt: '#f472b6', cap: '#f472b6' }
    });
    assert.equal(golfer.legs.skirt.visible, true);
    assert.equal(golfer.legs.capGroup.visible, false);
    assert.equal(golfer.legs.visorGroup.visible, true);
    assert.equal(golfer.legs.hairCrownFemale.visible, true);
    assert.equal('#' + golfer.colors.polo.color.getHexString(), '#f472b6');
    assert.equal('#' + golfer.colors.cap.color.getHexString(), '#f472b6');
    assert.equal('#' + golfer.colors.body.color.getHexString(), '#f7fbff');

    const checkFinite = () => {
      golfer.root.updateMatrixWorld(true);
      const pos = golfer.legs.femaleShirt.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
      }
      const grip = golfer.grip(golfer.club.pivot.position.clone());
      assert.ok(Number.isFinite(grip.x) && Number.isFinite(grip.y) && Number.isFinite(grip.z));
    };
    for (const phase of [-1, 0, 0.14, 1]) {
      golfer.pose(phase, 0);
      checkFinite();
    }
    golfer.reference();
    checkFinite();
  }
});

test('TourProGolfer builds seamless skinned comic rig with hair color, headwear, and dynamic swing', () => {
  const { buildSync } = require('esbuild');
  const result = buildSync({
    entryPoints: [require.resolve('../src/avatar/tour/TourProGolfer.ts')],
    bundle: true, platform: 'node', write: false
  });
  const mod = { exports: {} };
  vm.runInNewContext(result.outputFiles[0].text, { module: mod, require });
  const baseConfig = {
    preset: 'tour-pro',
    gender: 'male',
    headwear: 'cap',
    heightScale: 1,
    headScale: 1,
    torsoWidth: 1,
    shoulderWidth: 1,
    armThickness: 1,
    stanceLeanDeg: 22,
    style: 'solid',
    shorts: false,
    colors: {
      shirt: '#22a6b3',
      panel: '#f7fbff',
      pants: '#2c3f5e',
      cap: '#ff7022',
      skin: '#ffc394',
      hair: '#412622',
      glove: '#fffaf4',
      shoes: '#fffaf4'
    }
  };
  for (const quality of ['high', 'medium', 'tv']) {
    const pro = new mod.exports.TourProGolfer(baseConfig, quality);
    assert.equal(pro.bottomMode, 'long');
    assert.equal(pro.headDetails.capGroup.visible, true);
    assert.equal(pro.headDetails.hairCrown.visible, false);

    pro.configure({
      ...baseConfig,
      gender: 'female',
      headwear: 'none',
      colors: { ...baseConfig.colors, shirt: '#ec4899', cap: '#ec4899', hair: '#a6824e' }
    });
    assert.equal(pro.isFemale, true);
    assert.equal(pro.bottomMode, 'skirt');
    assert.equal(pro.headDetails.capGroup.visible, false);
    assert.equal(pro.headDetails.visorGroup.visible, false);
    assert.equal(pro.headDetails.hairCrown.visible, true);
    assert.equal('#' + pro.colors.polo.color.getHexString(), '#ec4899');
    assert.equal('#' + pro.colors.cap.color.getHexString(), '#ec4899');
    assert.equal('#' + pro.colors.body.color.getHexString(), '#f7fbff');
    assert.equal('#' + pro.colors.hair.color.getHexString(), '#a6824e');
    assert.ok(pro.colors.brow.color.r < pro.colors.hair.color.r);

    pro.configure({ ...baseConfig, gender: 'female', skirt: false, headwear: 'visor' });
    assert.equal(pro.bottomMode, 'long');
    assert.equal(pro.headDetails.visorGroup.visible, true);
    assert.equal(pro.headDetails.hairCrown.visible, true);

    for (const phase of [-1, 0, 0.14, 1]) {
      pro.pose(phase, 0);
      pro.root.updateMatrixWorld(true);
      const grip = pro.grip(pro.club.pivot.position.clone());
      assert.ok(Number.isFinite(grip.x) && Number.isFinite(grip.y) && Number.isFinite(grip.z));
      assert.ok(Number.isFinite(pro.rig.hips.position.x) && Number.isFinite(pro.rig.hips.position.y));
    }
    assert.ok(pro.rig.hips.rotation.y > 0.5, 'hips turn forward toward target at finish');
    pro.reference();
  }
});
