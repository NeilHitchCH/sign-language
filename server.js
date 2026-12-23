'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const pkg = require('./package.json');
const dictionary = require('./src/dictionary');
const vision = require('./src/vision');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '15mb' }));

  app.get('/healthz', (req, res) => {
    res.json({
      ok: true,
      dictionaryCount: dictionary.count,
      providersConfigured: vision.getConfiguredProviders()
    });
  });

  app.get('/version', (req, res) => {
    res.json({
      name: pkg.name,
      version: pkg.version
    });
  });

  app.get('/api/dictionary', (req, res) => {
    const { q = '', limit = '60', offset = '0' } = req.query;
    res.json(dictionary.searchDictionary(q, limit, offset));
  });

  app.post('/api/translate-text', (req, res) => {
    const text = req.body && typeof req.body.text === 'string' ? req.body.text : '';
    if (!text.trim()) {
      return res.status(400).json({ error: 'Please enter some text to sign.' });
    }
    if (text.length > 500) {
      return res.status(400).json({ error: 'Text must be 500 characters or fewer.' });
    }
    res.json(dictionary.buildSequence(text));
  });

  app.post('/api/analyze-clip', async (req, res) => {
    try {
      const { provider = 'gemini', frames, context = '' } = req.body || {};
      const headerKey = req.get('x-api-key') || '';
      const result = await vision.analyzeClip({
        provider,
        apiKey: headerKey,
        frames,
        context: typeof context === 'string' ? context.slice(0, 300) : ''
      });
      res.json(result);
    } catch (err) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Failed to analyze clip.' });
    }
  });

  app.use(express.static(path.join(__dirname, 'public'), {
    setHeaders(res, p) {
      if (/\.(html|js|css|webmanifest)$/.test(p)) {
        res.setHeader('Cache-Control', 'no-cache');
      }
      if (p.endsWith('sw.js')) {
        res.setHeader('Service-Worker-Allowed', '/');
      }
    }
  }));

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  return app;
}

function startServer(opts = {}) {
  const port = opts.port ?? (Number(process.env.PORT) || 8788);
  const app = createApp();
  const server = http.createServer(app);
  return new Promise((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      const addr = server.address();
      resolve({ app, server, port: addr.port });
    });
  });
}

if (require.main === module) {
  startServer().then(({ port }) => {
    console.log(`ASL Sign Studio v${pkg.version} listening on http://0.0.0.0:${port} (${dictionary.count} verified ASL video signs)`);
  });
}

module.exports = { createApp, startServer };
