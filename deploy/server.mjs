import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

import QRCode from 'qrcode';
import { WebSocket, WebSocketServer } from 'ws';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.m4a': 'audio/mp4',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.wasm',
  '.glb',
]);

const HASHED_ASSET_RE = /^\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(js|css)$/i;
const NO_CACHE_PATHS = new Set([
  '/',
  '/index.html',
  '/play.html',
  '/start.html',
  '/receiver.js',
  '/golf-cast.js',
  '/controller/',
  '/controller/index.html',
  '/controller/flutter_bootstrap.js',
  '/controller/main.dart.js',
  '/controller/manifest.json',
]);

const MAX_ROOMS = 200;
const ROOM_TTL_MS = 4 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 30 * 1000;

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self';");
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function cacheControlFor(urlPath) {
  if (urlPath === '/version.json') return 'no-store';
  if (HASHED_ASSET_RE.test(urlPath)) return 'public, max-age=31536000, immutable';
  if (urlPath.startsWith('/assets/') && urlPath.toLowerCase().endsWith('.glb')) {
    return 'no-cache';
  }
  if (NO_CACHE_PATHS.has(urlPath)) return 'no-cache';
  if (urlPath.startsWith('/controller/')) return 'public, max-age=86400';
  return 'no-cache';
}

function isBlockedPath(urlPath) {
  if (urlPath === '/course-editor.html' || urlPath === '/avatar-editor.html') return true;
  if (urlPath.startsWith('/__dev/')) return true;
  const segments = urlPath.split('/');
  if (segments.some(seg => seg.startsWith('.') && seg.length > 0)) return true;
  return false;
}

function resolveOrigin(req) {
  const rawProto = req.headers['x-forwarded-proto'];
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = (Array.isArray(rawProto) ? rawProto[0] : rawProto || 'http')
    .split(',')[0]
    .trim();
  const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost || '127.0.0.1:8080')
    .split(',')[0]
    .trim();
  const safeProto = proto === 'https' || proto === 'http' ? proto : 'http';
  if (!/^[A-Za-z0-9.:[\]-]+$/.test(host)) return `${safeProto}://127.0.0.1:8080`;
  return `${safeProto}://${host}`;
}

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function createServer({ publicDir = process.env.PUBLIC_DIR || '/app/public' } = {}) {
  const rootDir = path.resolve(publicDir);
  const rooms = new Map();

  function generateRoomCode() {
    for (let i = 0; i < 64; i++) {
      const code = String(crypto.randomInt(1000, 10000));
      if (!rooms.has(code)) return code;
    }
    return null;
  }

  function evictOldestRoomIfNeeded() {
    if (rooms.size < MAX_ROOMS) return;
    let oldestKey = null;
    let oldestTime = Infinity;
    for (const [key, room] of rooms) {
      if (room.lastActivity < oldestTime) {
        oldestTime = room.lastActivity;
        oldestKey = key;
      }
    }
    if (oldestKey !== null) {
      const room = rooms.get(oldestKey);
      rooms.delete(oldestKey);
      try {
        room?.host?.close();
      } catch {}
    }
  }

  function serveStatic(req, res) {
    setSecurityHeaders(res);

    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }

    let urlPath;
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      urlPath = decodeURIComponent(parsed.pathname);
    } catch {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    if (urlPath === '/controller') {
      res.statusCode = 302;
      res.setHeader('Location', '/controller/');
      res.end();
      return;
    }

    if (isBlockedPath(urlPath)) {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }

    let relPath = urlPath;
    if (relPath === '/') relPath = '/index.html';
    else if (relPath === '/controller/') relPath = '/controller/index.html';

    const candidate = path.resolve(rootDir, '.' + relPath);
    if (candidate !== rootDir && !candidate.startsWith(rootDir + path.sep)) {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }

    fs.stat(candidate, (err, stats) => {
      if (err || !stats.isFile()) {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }

      const ext = path.extname(candidate).toLowerCase();
      const cacheControl = cacheControlFor(urlPath);
      const etag = `"${stats.size.toString(16)}-${Math.trunc(stats.mtimeMs).toString(16)}"`;
      const lastModified = stats.mtime.toUTCString();

      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      res.setHeader('Cache-Control', cacheControl);

      if (cacheControl !== 'no-store') {
        res.setHeader('ETag', etag);
        res.setHeader('Last-Modified', lastModified);

        const ifNoneMatch = req.headers['if-none-match'];
        let notModified = false;
        if (typeof ifNoneMatch === 'string' && ifNoneMatch.trim().length > 0) {
          notModified = ifNoneMatch
            .split(',')
            .map(part => part.trim().replace(/^W\//i, ''))
            .some(tag => tag === etag || tag === '*');
        } else if (typeof req.headers['if-modified-since'] === 'string') {
          const ims = Date.parse(req.headers['if-modified-since']);
          if (Number.isFinite(ims) && Math.floor(stats.mtimeMs / 1000) * 1000 <= ims) {
            notModified = true;
          }
        }
        if (notModified) {
          res.statusCode = 304;
          res.end();
          return;
        }
      }

      if (method === 'HEAD') {
        res.setHeader('Content-Length', stats.size);
        res.end();
        return;
      }

      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      const shouldGzip =
        COMPRESSIBLE_EXTS.has(ext) &&
        stats.size > 1024 &&
        acceptEncoding.includes('gzip');

      if (shouldGzip) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        const stream = fs.createReadStream(candidate);
        const gzip = zlib.createGzip();
        stream.on('error', () => {
          if (!res.headersSent) res.statusCode = 500;
          res.end();
        });
        stream.pipe(gzip).pipe(res);
        return;
      }

      res.setHeader('Content-Length', stats.size);
      const stream = fs.createReadStream(candidate);
      stream.on('error', () => {
        if (!res.headersSent) res.statusCode = 500;
        res.end();
      });
      stream.pipe(res);
    });
  }

  const server = http.createServer(serveStatic);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    const origin = resolveOrigin(req);
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    let hostedCode = null;
    let joinedCode = null;
    let controllerSenderId = null;

    ws.on('message', async raw => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'createRoom') {
        if (hostedCode && rooms.has(hostedCode)) {
          const prev = rooms.get(hostedCode);
          if (prev.host === ws) {
            const url = `${origin}/controller/?room=${hostedCode}`;
            const qrSvg = await QRCode.toString(url, {
              type: 'svg',
              margin: 1,
              color: { dark: '#0b3027', light: '#f5f5e9' },
            });
            sendJson(ws, { type: 'roomCreated', code: hostedCode, url, qrSvg });
            return;
          }
        }
        evictOldestRoomIfNeeded();
        const code = generateRoomCode();
        if (!code) {
          sendJson(ws, { type: 'error', reason: 'Kein freier Raumcode verfügbar.' });
          return;
        }
        rooms.set(code, {
          code,
          host: ws,
          controllers: new Map(),
          nextSenderSeq: 0,
          lastActivity: Date.now(),
        });
        hostedCode = code;
        const url = `${origin}/controller/?room=${code}`;
        let qrSvg = '';
        try {
          qrSvg = await QRCode.toString(url, {
            type: 'svg',
            margin: 1,
            color: { dark: '#0b3027', light: '#f5f5e9' },
          });
        } catch {
          qrSvg = '';
        }
        sendJson(ws, { type: 'roomCreated', code, url, qrSvg });
        return;
      }

      if (msg.type === 'join') {
        const code = String(msg.code || '').replace(/\D/g, '').trim();
        const room = rooms.get(code);
        if (!room || room.host.readyState !== WebSocket.OPEN) {
          sendJson(ws, { type: 'error', reason: 'Raum nicht gefunden' });
          return;
        }
        if (joinedCode && controllerSenderId) {
          rooms.get(joinedCode)?.controllers.delete(controllerSenderId);
        }
        const senderId = `ws-${++room.nextSenderSeq}`;
        room.controllers.set(senderId, ws);
        room.lastActivity = Date.now();
        joinedCode = code;
        controllerSenderId = senderId;
        sendJson(ws, { type: 'joined', code, senderId });
        sendJson(room.host, { type: 'peerJoined', senderId });
        return;
      }

      if (msg.type === 'message' && joinedCode && controllerSenderId) {
        const room = rooms.get(joinedCode);
        if (!room || room.host.readyState !== WebSocket.OPEN) {
          sendJson(ws, { type: 'hostDisconnected' });
          return;
        }
        room.lastActivity = Date.now();
        sendJson(room.host, {
          type: 'message',
          senderId: controllerSenderId,
          payload: msg.payload,
        });
        return;
      }

      if (msg.type === 'reply' && hostedCode) {
        const room = rooms.get(hostedCode);
        if (!room || room.host !== ws) return;
        room.lastActivity = Date.now();
        if (msg.senderId === '*') {
          for (const ctrl of room.controllers.values()) {
            sendJson(ctrl, { type: 'message', payload: msg.payload });
          }
          return;
        }
        const target = room.controllers.get(String(msg.senderId || ''));
        if (target) {
          sendJson(target, { type: 'message', payload: msg.payload });
        }
      }
    });

    ws.on('close', () => {
      if (hostedCode) {
        const room = rooms.get(hostedCode);
        if (room && room.host === ws) {
          for (const ctrl of room.controllers.values()) {
            sendJson(ctrl, { type: 'hostDisconnected' });
          }
          rooms.delete(hostedCode);
        }
      }
      if (joinedCode && controllerSenderId) {
        const room = rooms.get(joinedCode);
        if (room) {
          room.controllers.delete(controllerSenderId);
          sendJson(room.host, { type: 'peerLeft', senderId: controllerSenderId });
        }
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref?.();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (now - room.lastActivity > ROOM_TTL_MS || room.host.readyState !== WebSocket.OPEN) {
        for (const ctrl of room.controllers.values()) {
          sendJson(ctrl, { type: 'hostDisconnected' });
        }
        rooms.delete(code);
      }
    }
  }, SWEEP_INTERVAL_MS);
  sweep.unref?.();

  server.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(sweep);
    wss.close();
  });

  return { server, wss, rooms };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT || 8080);
  const { server } = createServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`Sofa Open receiver & WS relay listening on :${port}`);
  });
}
