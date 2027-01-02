function createGolfPreview(castContext, namespace) {
  let frame, activeRequest, lastSenderId, lastMode, sequence = 0;
  let lastNamespace = namespace;
  let frameConfigKey = '';
  let pendingQueue = [];
  let revealFallbackTimer;
  let awaitingInitialScene = false;
  const pendingResumes = new Map();
  const reply = (senderId, data, ns = namespace) => castContext.sendCustomMessage(ns, senderId, data);

  function courseDisplayName(courseId) {
    if (courseId === 'castrop') return 'Golfclub Castrop-Rauxel';
    if (courseId === 'dortmund') return 'Golfrange Dortmund';
    if (courseId === 'pebble-beach') return 'Pebble Beach Golf Links';
    if (courseId === 'sylt') return 'Marine Golf Club Sylt';
    if (courseId === 'morsum') return 'Golfclub Morsum auf Sylt';
    if (courseId === 'norderney') return 'Golf-Club Norderney';
    if (courseId === 'westerwinkel') return 'Golfclub Wasserschloss Westerwinkel';
    return '';
  }

  function setHostLoading(visible, courseLabel = '') {
    if (typeof document.getElementById !== 'function') return;
    const el = document.getElementById('loading-overlay');
    if (el) el.hidden = !visible;
    const courseEl = document.getElementById('loading-course');
    if (courseEl) {
      courseEl.textContent = courseLabel;
      courseEl.hidden = !courseLabel;
    }
  }

  function clearRevealTimer() {
    if (revealFallbackTimer) {
      if (typeof clearTimeout === 'function') clearTimeout(revealFallbackTimer);
      revealFallbackTimer = undefined;
    }
  }

  function revealFrame() {
    clearRevealTimer();
    awaitingInitialScene = false;
    if (frame) frame.style.opacity = '1';
    setHostLoading(false);
  }

  function close() {
    clearRevealTimer();
    awaitingInitialScene = false;
    setHostLoading(false);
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
    } else if (opts.shadows === 'basic' || opts.shadows === 'vsm' || opts.shadows === 'soft') {
      parts.push(`shadows=${opts.shadows}`);
    }
    if (opts.fps === 30 || opts.fps === 60) {
      parts.push(`fps=${opts.fps}`);
    }
    if (opts.quality === 'high' || opts.quality === 'medium' || opts.quality === 'low' || opts.quality === 'tv') {
      parts.push(`quality=${opts.quality}`);
    }
    if (opts.aa === true || opts.aa === 1 || opts.aa === '1') {
      parts.push('aa=1');
    } else if (opts.aa === false || opts.aa === 0 || opts.aa === '0') {
      parts.push('aa=0');
    }
    if (typeof opts.theme === 'string' && opts.theme) {
      parts.push(`theme=${encodeURIComponent(opts.theme)}`);
    }
    return parts.join('&');
  }

  function ensureFrame(opts, allowRecreate = false, courseLabel = '') {
    const queryStr = buildFrameQuery(opts);
    if (frame) {
      if (!allowRecreate || frameConfigKey === queryStr) return;
      clearRevealTimer();
      frame.remove();
      frame = undefined;
      pendingQueue = [];
      pendingResumes.clear();
    }
    frame = document.createElement('iframe');
    frame.allow = 'autoplay';
    frame.title = 'Sofa Open';
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:20;background:#103b30;opacity:0;transition:opacity .25s ease';
    frameConfigKey = queryStr;
    awaitingInitialScene = true;
    setHostLoading(true, courseLabel);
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
      const hasInitialLoad = pendingQueue.some(item => item.command === 'start' || item.command === 'reset');
      if (pendingQueue.length > 0) {
        const toFlush = pendingQueue;
        pendingQueue = [];
        for (const item of toFlush) {
          frame.contentWindow.postMessage(item, location.origin);
        }
      }
      if (!hasInitialLoad) {
        revealFrame();
      } else {
        clearRevealTimer();
        revealFallbackTimer = setTimeout(revealFrame, 2000);
      }
    } else if (pendingResumes.has(data.request)) {
      const req = pendingResumes.get(data.request);
      pendingResumes.delete(data.request);
      reply(req.senderId, { ...data, [req.mode]: req.revision }, req.namespace);
    } else if (activeRequest && data.request === activeRequest.token) {
      const key = activeRequest.mode;
      reply(activeRequest.senderId, { ...data, [key]: activeRequest.revision }, activeRequest.namespace);
      if (awaitingInitialScene && data.type === 'invalidSave') {
        close();
        return;
      }
      if (awaitingInitialScene && (data.type === 'state' || data.type === 'reset')) revealFrame();
      if (data.type !== 'started') activeRequest = undefined;
    } else if ((data.type === 'snapshot' || data.type === 'turn' || data.type === 'holeComplete' || data.type === 'state') && lastSenderId) {
      reply(lastSenderId, { ...data, [lastMode || 'golfGame']: 0 }, lastNamespace);
    }
  });

  return function handle(senderId, message, messageNamespace = namespace) {
    const isGame = typeof message?.golfGame === 'string';
    const isPreview = typeof message?.golfPreview === 'string';
    if (!isGame && !isPreview) return false;

    const mode = isGame ? 'golfGame' : 'golfPreview';
    const restoring = isGame && message.golfGame === 'restore';
    const command = restoring ? 'start' : isGame ? message.golfGame : message.golfPreview;
    const allowed = isGame
      ? ['start', 'resume', 'music', 'state', 'shot', 'selectHole', 'nextHole', 'reset', 'close', 'camera', 'greenGrid', 'scorecard']
      : ['shot', 'reset', 'close'];
    if (!allowed.includes(command)) return false;

    const revision = message.revision;
    if (!Number.isSafeInteger(revision) || revision < 0) return true;

    lastSenderId = senderId;
    lastMode = mode;
    lastNamespace = messageNamespace;

    // Audio changes must not take ownership of an in-flight shot request.
    if (command === 'music') {
      if (frame?.dataset.ready === 'true' && typeof message.music === 'boolean') {
        frame.contentWindow.postMessage({ command, mode, music: message.music }, location.origin);
      }
      return true;
    }
    if (command === 'resume') {
      if (!frame) {
        reply(senderId, { [mode]: revision, type: 'idle' }, messageNamespace);
      } else {
        // A reconnected phone can have a new sender ID while a request or shot is still running.
        if (activeRequest && activeRequest.mode === mode) {
          activeRequest.senderId = senderId;
          activeRequest.namespace = messageNamespace;
        }
        const token = ++sequence;
        pendingResumes.set(token, { senderId, revision, mode, namespace: messageNamespace });
        const payload = { command, mode, request: token };
        if (frame.dataset.ready === 'true') frame.contentWindow.postMessage(payload, location.origin);
        else enqueuePending(payload);
      }
      return true;
    }
    if (command === 'close') {
      close();
      reply(senderId, { [mode]: revision, type: 'closed' }, messageNamespace);
      return true;
    }

    const shot = message.shot;
    if (command === 'shot' && (!shot || typeof shot.power !== 'number')) {
      reply(senderId, { [mode]: revision, type: 'invalid' }, messageNamespace);
      return true;
    }

    // Live state updates are fire-and-forget when a shot isn't running
    if (command === 'state' && activeRequest?.command === 'shot') {
      return true;
    }
    if (activeRequest?.command === 'shot') {
      reply(senderId, { [mode]: revision, type: 'busy' }, messageNamespace);
      return true;
    }

    if (command === 'start') {
      reply(senderId, { [mode]: revision, type: 'loading' }, messageNamespace);
    }
    const allowRecreate = command === 'start' || (isPreview && command === 'reset');
    const targetCourseId = restoring
      ? (message.checkpoint && typeof message.checkpoint === 'object' ? message.checkpoint.course : undefined)
      : message.course;
    ensureFrame(
      {
        bench: Boolean(message.bench),
        res: message.res,
        shadows: message.shadows,
        fps: message.fps,
        quality: message.quality,
        aa: message.aa,
        theme: message.theme
      },
      allowRecreate,
      courseDisplayName(targetCourseId)
    );
    const token = ++sequence;
    if (command !== 'state' || !activeRequest) {
      activeRequest = { senderId, revision, token, mode, command, namespace: messageNamespace };
    }

    if (command === 'shot') {
      const timerRequest = activeRequest;
      setTimeout(() => {
        if (activeRequest === timerRequest) {
          activeRequest = undefined;
          reply(timerRequest.senderId, { [mode]: revision, type: 'timeout' }, timerRequest.namespace);
        }
      }, 28000);
    }

    const payload = {
      mode,
      command,
      request: token,
      turnId: message.turnId,
      checkpoint: restoring ? (message.checkpoint ?? null) : undefined,
      hole: message.hole,
      course: message.course,
      roundLength: message.roundLength,
      music: message.music,
      players: message.players,
      playerNames: message.playerNames,
      playerColors: message.playerColors,
      playerHandicaps: message.playerHandicaps,
      playerTees: message.playerTees,
      tee: message.tee,
      theme: message.theme,
      hud: message.hud,
      // Forward all bag IDs unchanged. Only the game knows the active lie and stroke count.
      clubId: message.clubId,
      aimOffsetDeg: message.aimOffsetDeg,
      spinMode: message.spinMode,
      liveBackswing: message.liveBackswing,
      liveFaceDeg: message.liveFaceDeg,
      liveSideSpin: message.liveSideSpin,
      practiceSwing: message.practiceSwing,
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
