import { randomUUID } from 'node:crypto';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, normalizePath, type Plugin } from 'vite';

function devSavePlugin(): Plugin {
  const savedContent = new Map<string, string>();
  return {
    name: 'golf2-dev-save',
    async handleHotUpdate({ file, read }) {
      // The editor already has the saved state. Vite still invalidates its module cache
      // before this hook, so a newly opened page reads the latest file.
      const content = savedContent.get(file);
      if (content !== undefined && await read() === content) return [];
      savedContent.delete(file);
    },
    configureServer(server) {
      server.middlewares.use('/__dev/save-course', (req, res, next) => {
        if (req.method !== 'POST') return next();
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const ALLOWED_COURSES: Record<string, string> = {
              castrop: 'castrop.course.json',
              dortmund: 'dortmund.course.json',
              'pebble-beach': 'pebble-beach.course.json',
              sylt: 'sylt.course.json',
              morsum: 'morsum.course.json',
              norderney: 'norderney.course.json',
              westerwinkel: 'westerwinkel.course.json'
            };
            const requestedId =
              parsed && typeof parsed === 'object' && typeof parsed.courseId === 'string'
                ? parsed.courseId
                : parsed && typeof parsed === 'object' && typeof parsed.id === 'string'
                  ? parsed.id
                  : 'dortmund';
            const filename = ALLOWED_COURSES[requestedId];
            if (!filename) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: `Unknown courseId: ${requestedId}` }));
              return;
            }
            const payload = parsed && typeof parsed === 'object' && parsed.data ? parsed.data : parsed;
            if (payload?.id !== requestedId || !Array.isArray(payload.holes) || payload.holes.length === 0) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Course id and a non-empty hole list are required' }));
              return;
            }
            const target = normalizePath(resolve(__dirname, '../../packages/golf-core/src/course', filename));
            const content = JSON.stringify(payload, null, 2) + '\n';
            const temp = `${target}.${randomUUID()}.tmp`;
            try {
              writeFileSync(temp, content, { flag: 'wx' });
              renameSync(temp, target);
            } finally {
              rmSync(temp, { force: true });
            }
            savedContent.set(target, content);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, path: target, courseId: requestedId }));
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });

      server.middlewares.use('/__dev/save-avatar', (req, res, next) => {
        if (req.method !== 'POST') return next();
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const target = resolve(__dirname, 'src/avatar/avatarConfig.json');
            writeFileSync(target, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, path: target }));
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });
    }
  };
}

const receiverOnly = process.env.RECEIVER_ONLY === '1';

export default defineConfig({
  base: './',
  define: {
    __LOCAL_TOOLS__: JSON.stringify(!receiverOnly)
  },
  plugins: [devSavePlugin()],
  server: {
    host: true,
    port: 5173,
    open: '/play.html'
  },
  build: {
    target: 'es2020',
    rollupOptions: {
      input: receiverOnly
        ? {
            receiver: resolve(__dirname, 'index.html'),
            play: resolve(__dirname, 'play.html'),
            start: resolve(__dirname, 'start.html')
          }
        : {
            receiver: resolve(__dirname, 'index.html'),
            play: resolve(__dirname, 'play.html'),
            start: resolve(__dirname, 'start.html'),
            courseEditor: resolve(__dirname, 'course-editor.html'),
            avatarEditor: resolve(__dirname, 'avatar-editor.html')
          }
    }
  }
});
