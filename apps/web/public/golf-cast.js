function createGolfPreview(castContext, namespace) {
  let frame, activeRequest, lastSenderId, lastMode, sequence = 0;
  let frameConfigKey = '';
  let pendingQueue = [];
  const pendingResumes = new Map();
  const reply = (senderId, data) => castContext.sendCustomMessage(namespace, senderId, data);

  function close() {
    frame?.remove();
    frame = activeRequest = undefined;
    frameConfigKey = '';
    pendingQueue = [];
    pendingResumes.clear();
  }

  function buildFrameQuery(opts) {
    const parts = ['tv=1'];
    if (opts.bench) parts.push('bench=1');
    if (typeof opts.res === 'number' && Number.isFinite(opts.res)) {
      parts.push(`res=${Math.round(opts.res)}`);
    }
    if (opts.shadows === false || opts.shadows === 0 || opts.shadows === '0' || opts.shadows === 'off') {
      parts.push('shadows=0');
    } else if (opts.shadows === 'basic' || opts.shadows === 'soft') {
      parts.push(`shadows=${opts.shadows}`);
    }
    if (opts.fps === 30 || opts.fps === 60) {
      parts.push(`fps=${opts.fps}`);
    }
    if (typeof opts.theme === 'string' && opts.theme) {
      parts.push(`theme=${encodeURIComponent(opts.theme)}`);
    }
    return parts.join('&');
  }

  function ensureFrame(opts, allowRecreate = false) {
    const queryStr = buildFrameQuery(opts);
    if (frame) {
      if (!allowRecreate || frameConfigKey === queryStr) return;
      frame.remove();
      frame = undefined;
      pendingQueue = [];
      pendingResumes.clear();
    }
    frame = document.createElement('iframe');
    frame.title = 'SwingClub · GolfRange Dortmund';
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:20;background:#103b30';
    frameConfigKey = queryStr;
    frame.src = `./play.html?${queryStr}&v=${Date.now()}`;
    document.body.append(frame);
  }

  function enqueuePending(payload) {
    if (payload.command === 'state') {
      const idx = pendingQueue.findIndex(item => item.command === 'state');
      if (idx >= 0) {
        pendingQueue[idx] = payload;
        return;
      }
    }
    pendingQueue.push(payload);
  }

  window.addEventListener('message', event => {
    if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (data?.source !== 'swingclub-golf') return;
    if (data.type === 'ready') {
      frame.dataset.ready = 'true';
      if (pendingQueue.length > 0) {
        const toFlush = pendingQueue;
        pendingQueue = [];
        for (const item of toFlush) {
          frame.contentWindow.postMessage(item, location.origin);
        }
      }
    } else if (pendingResumes.has(data.request)) {
      const req = pendingResumes.get(data.request);
      pendingResumes.delete(data.request);
      reply(req.senderId, { ...data, [req.mode]: req.revision });
    } else if (activeRequest && data.request === activeRequest.token) {
      const key = activeRequest.mode;
      reply(activeRequest.senderId, { ...data, [key]: activeRequest.revision });
      if (data.type !== 'started') activeRequest = undefined;
    } else if ((data.type === 'snapshot' || data.type === 'turn' || data.type === 'holeComplete' || data.type === 'state') && lastSenderId) {
      reply(lastSenderId, { ...data, [lastMode || 'golfGame']: 0 });
    }
  });

  return function handle(senderId, message) {
    const isGame = typeof message?.golfGame === 'string';
    const isPreview = typeof message?.golfPreview === 'string';
    if (!isGame && !isPreview) return false;

    const mode = isGame ? 'golfGame' : 'golfPreview';
    const command = isGame ? message.golfGame : message.golfPreview;
    const allowed = isGame
      ? ['start', 'resume', 'state', 'shot', 'selectHole', 'nextHole', 'reset', 'close', 'camera', 'greenGrid', 'scorecard']
      : ['shot', 'reset', 'close'];
    if (!allowed.includes(command)) return false;

    const revision = message.revision;
    if (!Number.isSafeInteger(revision) || revision < 0) return true;

    lastSenderId = senderId;
    lastMode = mode;

    if (command === 'resume') {
      if (!frame) {
        reply(senderId, { [mode]: revision, type: 'idle' });
      } else {
        // A reconnected phone can have a new sender ID while a request or shot is still running.
        if (activeRequest && activeRequest.mode === mode) {
          activeRequest.senderId = senderId;
        }
        const token = ++sequence;
        pendingResumes.set(token, { senderId, revision, mode });
        const payload = { command, mode, request: token };
        if (frame.dataset.ready === 'true') frame.contentWindow.postMessage(payload, location.origin);
        else enqueuePending(payload);
      }
      return true;
    }
    if (command === 'close') {
      close();
      reply(senderId, { [mode]: revision, type: 'closed' });
      return true;
    }

    const shot = message.shot;
    if (command === 'shot' && (!shot || typeof shot.power !== 'number')) {
      reply(senderId, { [mode]: revision, type: 'invalid' });
      return true;
    }

    // Live state updates are fire-and-forget when a shot isn't running
    if (command === 'state' && activeRequest?.command === 'shot') {
      return true;
    }
    if (activeRequest?.command === 'shot') {
      reply(senderId, { [mode]: revision, type: 'busy' });
      return true;
    }

    const allowRecreate = command === 'start' || (isPreview && command === 'reset');
    ensureFrame(
      {
        bench: Boolean(message.bench),
        res: message.res,
        shadows: message.shadows,
        fps: message.fps,
        theme: message.theme
      },
      allowRecreate
    );
    const token = ++sequence;
    if (command !== 'state' || !activeRequest) {
      activeRequest = { senderId, revision, token, mode, command };
    }

    if (command === 'shot') {
      const timerRequest = activeRequest;
      setTimeout(() => {
        if (activeRequest === timerRequest) {
          activeRequest = undefined;
          reply(timerRequest.senderId, { [mode]: revision, type: 'timeout' });
        }
      }, 28000);
    }

    const payload = {
      mode,
      command,
      request: token,
      turnId: message.turnId,
      hole: message.hole,
      players: message.players,
      playerNames: message.playerNames,
      tee: message.tee,
      theme: message.theme,
      hud: message.hud,
      clubId: message.clubId,
      aimOffsetDeg: message.aimOffsetDeg,
      liveBackswing: message.liveBackswing,
      liveFaceDeg: message.liveFaceDeg,
      cameraMode: message.cameraMode,
      greenGrid: message.greenGrid,
      scorecard: message.scorecard,
      hint: message.hint,
      shot
    };

    if (frame.dataset.ready === 'true') frame.contentWindow.postMessage(payload, location.origin);
    else enqueuePending(payload);
    return true;
  };
}
