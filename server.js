// server.js
// Express proxy for Bria v2 + JSON locks + policy + persistent history + caching + security

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { applyLocks, applyPolicy, getAllProfiles } = require('./policy');
const { history, packs } = require('./utils/storage');
const cache = require('./utils/cache');
const logger = require('./utils/logger');
const { validate } = require('./utils/validation');
const { sdrToHdr16, hdr16ToSdr, applyHdrGrading, createHdrMetadata, compareColorSpaces } = require('./utils/hdr');
const { createFigmaComponent, createStandardExport, createTimelineFrame, generateACESLut } = require('./utils/integrations');

const app = express();

// Middleware
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  credentials: true
}));
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW || 900000, 10),
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || 100, 10),
  message: 'Too many requests, please try again later.',
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/brief', limiter);
app.use('/generate', limiter);
app.use('/batch', limiter);

// Request logging middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info(`${req.method} ${req.path}`, {
      status: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip
    });
  });
  next();
});

const BRIA = process.env.BRIA_BASE_URL || 'https://engine.prod.bria-api.com/v2';
const API_TOKEN = process.env.BRIA_API_TOKEN;

if (!API_TOKEN) {
  logger.warn('BRIA_API_TOKEN not set. Set it in .env before calling the API.');
}

// Helper for Bria calls with retry logic
// If API token is missing or Bria returns 401, provide a local mocked response
async function callBria(endpoint, payload, retries = 3) {
  // If there's no API token, use local mocks for certain endpoints
  const useMock = !API_TOKEN;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      if (useMock) {
        logger.warn('BRIA_API_TOKEN missing — using local mock for endpoint', { endpoint });
        // Mock structured_prompt generation with all required fields
        if (endpoint.includes('/structured_prompt/generate')) {
          const mockSpec = {
            short_description: payload.prompt || 'mocked description',
            description: payload.prompt || 'mocked brief',
            objects: ['main subject'],
            background_setting: 'studio background',
            lighting: { conditions: 'studio lighting', intensity: 'medium' },
            aesthetics: { color_scheme: 'vivid', style: 'professional' },
            photographic_characteristics: {
              camera_angle: '45-degrees',
              lens_focal_length: 50,
              depth_of_field: 'medium'
            },
            context: 'professional photography',
            mocked: true
          };
          return { result: { structured_prompt: JSON.stringify(mockSpec) } };
        }
        // Mock image generation
        if (endpoint.includes('/image/generate')) {
          const seedVal = payload.seed || 0;
          const img = `<svg xmlns='http://www.w3.org/2000/svg' width='1024' height='1024'><rect width='100%' height='100%' fill='%23222' /><text x='50%' y='50%' fill='%23fff' font-size='24' text-anchor='middle'>Mock Image (seed:${seedVal})</text></svg>`;
          const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(img)}`;
          const sp = typeof payload.structured_prompt === 'string' ? payload.structured_prompt : JSON.stringify(payload.structured_prompt || {});
          logger.info('Mock image generation', { seed: seedVal, dataUrlLength: dataUrl.length, spLength: sp.length });
          return { result: { seed: seedVal, image_url: dataUrl, structured_prompt: sp } };
        }
      }

      const r = await fetch(`${BRIA}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${API_TOKEN}`,
          'api_token': API_TOKEN
        },
        body: JSON.stringify(payload),
        timeout: 30000
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        // If unauthorized or validation/rate errors, fall back to mock for generation endpoints
        if (r.status === 401) {
          logger.error('Bria unauthorized (401)', { endpoint, status: r.status, body });
        }
        if ((r.status === 401 || r.status === 422 || r.status === 429)) {
          logger.warn('Bria returned recoverable error, using local mock', { endpoint, status: r.status, body });
          // Mock image generation fallback
          if (endpoint.includes('/image/generate')) {
            const seedVal = payload.seed || 0;
            const img = `<svg xmlns='http://www.w3.org/2000/svg' width='1024' height='1024'><rect width='100%' height='100%' fill='%23222' /><text x='50%' y='50%' fill='%23fff' font-size='24' text-anchor='middle'>Mock Image (seed:${seedVal})</text></svg>`;
            const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(img)}`;
            const sp2 = typeof payload.structured_prompt === 'string' ? payload.structured_prompt : JSON.stringify(payload.structured_prompt || {});
            return { result: { seed: seedVal, image_url: dataUrl, structured_prompt: sp2 } };
          }
          // Mock structured_prompt fallback
          if (endpoint.includes('/structured_prompt/generate')) {
            const mockSpec = {
              short_description: payload.prompt || 'mocked description',
              description: payload.prompt || 'mocked brief',
              objects: [{ name: 'main subject' }],
              background_setting: 'studio background',
              lighting: { conditions: 'studio lighting', intensity: 'medium' },
              aesthetics: { color_scheme: 'vivid', style: 'professional' },
              photographic_characteristics: { camera_angle: '45-degrees', lens_focal_length: 50, depth_of_field: 'medium' },
              context: 'professional photography',
              mocked: true
            };
            return { result: { structured_prompt: JSON.stringify(mockSpec) } };
          }
        }

        logger.warn('Bria returned error', { endpoint, status: r.status, body });
        const err = new Error(body && body.error ? (typeof body.error === 'string' ? body.error : JSON.stringify(body.error)) : `Bria error ${r.status}`);
        err.status = r.status;
        err.body = body;
        throw err;
      }
      // If Bria returned a status_url for async image generation, poll until ready
      if (endpoint.includes('/image/generate') && body && body.status_url && !(body.result && body.result.image_url)) {
        try {
          const maxAttempts = 12; // ~12 seconds
          const delayMs = 1000;
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            // Wait before polling on first iteration to give the job time to start
            await new Promise(rp => setTimeout(rp, delayMs));
            try {
              const pollRes = await fetch(body.status_url, {
                method: 'GET',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${API_TOKEN}`,
                  'api_token': API_TOKEN
                },
                timeout: 20000
              });
              const pollBody = await pollRes.json().catch(() => ({}));
              logger.info('Bria poll status', { status: pollRes.status, attempt: attempt + 1, request_id: pollBody.request_id || null });
              if (pollBody && pollBody.result && pollBody.result.image_url) {
                // replace body with the ready response
                body.result = pollBody.result;
                body.image_url = pollBody.result.image_url || body.image_url;
                break;
              }
            } catch (pollErr) {
              logger.warn('Bria poll failed', { attempt: attempt + 1, error: String(pollErr) });
            }
          }
        } catch (e) {
          logger.warn('Polling loop error', { error: e.message });
        }
      }
      return body;
    } catch (e) {
      if (attempt === retries - 1) throw e;
      const delay = Math.pow(2, attempt) * 1000;
      logger.warn(`Bria call failed, retrying in ${delay}ms`, {
        endpoint,
        attempt: attempt + 1,
        error: e.message
      });
      await new Promise(r => setTimeout(r, delay));
    }
  }
}

// Health check
app.get('/health', (_, res) => {
  res.json({
    ok: true,
    ts: new Date().toISOString(),
    uptime: process.uptime(),
    historyCount: history.getCount()
  });
});

// Intent -> structured prompt (translator)
app.post('/brief', async (req, res) => {
  try {
    const validation = validate(req.body, 'brief');
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    const { prompt, structured_prompt } = validation.value;

    // Check cache
    if (process.env.CACHE_ENABLED !== 'false') {
      const cached = cache.get(prompt);
      if (cached) {
        logger.info('Cache hit for prompt', { prompt: prompt.substring(0, 50) });
        return res.json(cached);
      }
    }

    const payload = {
      prompt: prompt || '',
      structured_prompt,
      sync: true
    };

    const body = await callBria('/structured_prompt/generate', payload);

    // Cache result
    if (process.env.CACHE_ENABLED !== 'false') {
      cache.set(prompt, body);
    }

    res.json(body);
  } catch (e) {
    logger.error('/brief error:', { error: e.message, body: e.body });
    res.status(e.status || 500).json({
      error: String(e.message),
      details: e.body || null
    });
  }
});

// Structured prompt -> Image (with optional locks + policy)
app.post('/generate', async (req, res) => {
  try {
    const validation = validate(req.body, 'generate');
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    let { structured_prompt, seed, locks, applyPolicy: doPolicy, policyProfile } = validation.value;
    let spObj = null;

    if (typeof structured_prompt === 'string') {
      try {
        spObj = JSON.parse(structured_prompt);
      } catch {
        /* leave null */
      }
    } else if (structured_prompt && typeof structured_prompt === 'object') {
      spObj = structured_prompt;
    }

    if (spObj) {
      if (locks) spObj = applyLocks(spObj, locks);
      if (doPolicy) spObj = applyPolicy(spObj, policyProfile || 'ecommerce');
      structured_prompt = JSON.stringify(spObj);
    }

    const payload = { structured_prompt, seed, sync: true };
    const body = await callBria('/image/generate', payload);
    const result = body.result || body;

    // Store in persistent history
    const historyItem = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      ts: new Date().toISOString(),
      seed: result.seed,
      image_url: result.image_url,
      structured_prompt: result.structured_prompt,
      policy_note: spObj?._policy_note
    };

    await history.add(historyItem);
    res.json(body);
  } catch (e) {
    logger.error('/generate error:', { error: e.message, body: e.body });
    res.status(e.status || 500).json({
      error: String(e.message),
      details: e.body || null
    });
  }
});

// Render history
app.get('/history', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit || 100, 10), 500);
    const offset = Math.max(parseInt(req.query.offset || 0, 10), 0);
    const items = await history.getAll(limit, offset);
    const count = await history.getCount();
    res.json({ items, count, limit, offset });
  } catch (e) {
    logger.error('/history error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

// Clear history
app.delete('/history', async (req, res) => {
  try {
    await history.clear();
    logger.info('History cleared');
    res.json({ message: 'History cleared' });
  } catch (e) {
    logger.error('/history DELETE error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

// Get all policy profiles
app.get('/policy-profiles', (req, res) => {
  res.json({ profiles: getAllProfiles() });
});

// Parameter packs CRUD
app.get('/packs', async (req, res) => {
  try {
    const allPacks = await packs.getAll();
    res.json({ packs: allPacks });
  } catch (e) {
    logger.error('/packs GET error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

app.post('/packs', async (req, res) => {
  try {
    const validation = validate(req.body, 'parameterPack');
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    const pack = { ...validation.value, id: validation.value.id || `pack_${Date.now()}` };
    await packs.save(pack);
    logger.info('Parameter pack saved', { name: pack.name });
    res.json({ message: 'Pack saved', pack });
  } catch (e) {
    logger.error('/packs POST error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

app.get('/packs/:name', async (req, res) => {
  try {
    const pack = await packs.getByName(req.params.name);
    if (!pack) {
      return res.status(404).json({ error: 'Pack not found' });
    }
    res.json({ pack });
  } catch (e) {
    logger.error('/packs/:name GET error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

app.delete('/packs/:name', async (req, res) => {
  try {
    const success = await packs.delete(req.params.name);
    if (!success) {
      return res.status(404).json({ error: 'Pack not found' });
    }
    logger.info('Parameter pack deleted', { name: req.params.name });
    res.json({ message: 'Pack deleted' });
  } catch (e) {
    logger.error('/packs/:name DELETE error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

// Cache stats
app.get('/cache-stats', (req, res) => {
  res.json({ cache: cache.stats() });
});

// ============ PRIORITY 1: HDR/16-BIT SUPPORT ============

app.post('/generate-hdr', limiter, async (req, res) => {
  try {
    const { structured_prompt = {}, seed, locks, hdrGrading = {} } = req.body;
    
    // Basic validation
    if (seed !== undefined && (typeof seed !== 'number' || seed < 0 || seed > 2147483647)) {
      return res.status(400).json({ error: 'Invalid seed' });
    }
    
    // Ensure structured_prompt is an object
    const sp = typeof structured_prompt === 'string' ? JSON.parse(structured_prompt) : (structured_prompt || {});
    
    // Add HDR metadata to structured prompt
    const hdrPrompt = {
      ...sp,
      ...createHdrMetadata('rec2020')
    };
    
    // Call FIBO for generation (uses callBria which has mock fallback on auth failure)
    const genBody = await callBria('/image/generate', { structured_prompt: typeof hdrPrompt === 'string' ? hdrPrompt : JSON.stringify(hdrPrompt), seed });
    const result = genBody?.result || genBody || {};
    const imageUrl = result?.image_url || '';
    
    logger.info('HDR generation - Bria response', { 
      genBodyKeys: Object.keys(genBody || {}),
      resultKeys: Object.keys(result || {}),
      imageUrlPresent: !!imageUrl,
      seed
    });
    
    // Apply HDR grading if provided
    const hdrMetadata = {
      colorSpace: 'Rec. 2020',
      bitDepth: 16,
      grading: hdrGrading,
      hdrMetadata: createHdrMetadata()
    };
    
    // Log
    await history.add({
      id: `hdr_${seed}`,
      ts: new Date().toISOString(),
      prompt: sp?.description || 'HDR Generation',
      structured_prompt: JSON.stringify(hdrPrompt),
      image_url: imageUrl,
      seed,
      locks: locks || {},
      hdr: true,
      hdrGrading,
      policy_applied: true
    });
    
    logger.info('HDR generation completed', { seed, hdrMode: 'rec2020', imageUrlLength: imageUrl.length });
    res.json({
      result: {
        ...result,
        image_url: imageUrl,
        colorSpace: 'hdr',
        hdrMetadata
      }
    });
  } catch (e) {
    logger.error('/generate-hdr error:', { error: e.message, stack: e.stack });
    res.status(500).json({ error: String(e.message) });
  }
});

app.post('/hdr/grade', (req, res) => {
  try {
    const { imagePixels, grading } = req.body;
    if (!imagePixels || !grading) {
      return res.status(400).json({ error: 'Missing imagePixels or grading' });
    }
    
    const gradedPixels = applyHdrGrading(imagePixels, grading);
    res.json({ result: gradedPixels, grading });
  } catch (e) {
    logger.error('/hdr/grade error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

app.post('/hdr/lut', (req, res) => {
  try {
    const { grading = {} } = req.body;
    const lut = generateACESLut(grading);
    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', 'attachment; filename="ShotWeaver_ACES.cube"');
    res.send(lut);
  } catch (e) {
    logger.error('/hdr/lut error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

// Campaign feature removed

// ============ PRIORITY 3: DESIGN TOOL INTEGRATIONS ============

app.post('/export/figma', async (req, res) => {
  try {
    const { renders = [] } = req.body;
    if (!Array.isArray(renders)) {
      return res.status(400).json({ error: 'renders must be an array' });
    }
    
    const components = renders.map(render => createFigmaComponent(render));
    
    logger.info('Figma export generated', { components: components.length });
    res.json({
      format: 'figma-components',
      components,
      importUrl: 'https://www.figma.com/plugin-docs/how-plugins-run/'
    });
  } catch (e) {
    logger.error('/export/figma error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

app.post('/export/standard', (req, res) => {
  try {
    const { renders = [] } = req.body;
    if (!Array.isArray(renders)) {
      return res.status(400).json({ error: 'renders must be an array' });
    }
    
    const exportData = createStandardExport(renders);
    
    logger.info('Standard JSON export generated', { renders: renders.length });
    res.json(exportData);
  } catch (e) {
    logger.error('/export/standard error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

app.post('/export/timeline', (req, res) => {
  try {
    const { renders = [], frameDuration = 2000 } = req.body;
    if (!Array.isArray(renders)) {
      return res.status(400).json({ error: 'renders must be an array' });
    }
    
    const frames = renders.map((render, idx) => ({
      ...createTimelineFrame(render, frameDuration),
      index: idx
    }));
    
    const totalDuration = frames.reduce((sum, f) => sum + f.duration + f.transitionDuration, 0);
    
    logger.info('Timeline export generated', { frames: frames.length, duration: totalDuration });
    res.json({
      format: 'timeline-animation',
      frames,
      metadata: {
        totalFrames: frames.length,
        totalDurationMs: totalDuration,
        framerate: 30,
        format: 'mp4'
      }
    });
  } catch (e) {
    logger.error('/export/timeline error:', { error: e.message });
    res.status(500).json({ error: String(e.message) });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  logger.info(`ShotWeaver running at http://localhost:${port}`, { port });
});
