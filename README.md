# ShotWeaver v0.3.0

JSON-native, production-ready visual generation system built on Bria's FIBO model.

**Key Features**:
- 🎆 **HDR/16-Bit Support** - ACES tone mapping, LUT export
- 📤 **Design Tool Integrations** - Figma, JSON, Timeline, LUT exports
- 🎬 **Storyboard & Batch Workflows** - Multi-shot sequences and CSV rendering

## Quick Start

```bash
npm install
cp .env.example .env
# Edit .env with BRIA_API_TOKEN
npm run dev
# Open http://localhost:3000
```

## Features

### Tabs
- **⚙ Generate** - Single image with controls
- **🎬 Storyboard** - Multi-shot sequences
- **📦 Batch** - CSV rendering
- **📤 Export** - Figma, JSON, Timeline, LUT
- **🎆 HDR** - 16-bit HDR + color grading
- **⏱ History** - Render history

### Core Capabilities
- Deterministic outputs (seed-based)
- Policy enforcement (4 profiles)
- Persistent storage (SQLite)
- Caching (MD5-based)
- Rate limiting (100 req/15min)
- Structured logging (Winston)

## Installation & Setup

```bash
npm install
cp .env.example .env
# Edit .env with BRIA_API_TOKEN
```

## Running

**Development:**
```bash
npm run dev          # http://localhost:3000
npm test             # Run Jest tests
npm run lint         # Check code quality
```

**Production:**
```bash
docker-compose up -d # Deploy in Docker
docker-compose logs -f
docker-compose down
```

## API Endpoints (20 Total)

**Generation & History:**
- `POST /brief` - Translate prompt to structured JSON
- `POST /generate` - Generate image with controls
- `GET /history` - Render history with pagination
- `DELETE /history/:id` - Remove render

**Parameter Packs:**
- `GET /packs` - List saved packs
- `POST /packs` - Save new pack
- `GET /packs/:id` - Get pack details
- `PUT /packs/:id` - Update pack
- `DELETE /packs/:id` - Delete pack

**Batch Processing:**
- `POST /batch` - CSV batch render
- `GET /batch/progress` - Status tracking
- `GET /batch/report` - Results summary

**Policy & System:**
- `GET /policies` - Available policy profiles
- `GET /health` - Health check
- `GET /cache-stats` - Cache statistics

**HDR & Color:**
- `POST /generate-hdr` - Generate HDR image
- `POST /hdr/grade` - Apply color grading
- `POST /hdr/lut` - Export ACES LUT file

**Export Integrations:**
- `POST /export/figma` - Export as Figma component
- `POST /export/standard` - Standard JSON export
- `POST /export/timeline` - Animation timeline format

## Configuration

Create `.env`:
```bash
BRIA_API_TOKEN=your-token
PORT=3000
NODE_ENV=development
CACHE_TTL=3600000
BATCH_CONCURRENCY=3
RATE_LIMIT_MAX_REQUESTS=100
RATE_LIMIT_WINDOW=900000
```

See `.env.example` for all options.

## Documentation



## Architecture

| Component | Purpose |
|-----------|---------|
| `server.js` | Express API with 20 endpoints |
| `policy.js` | Lock enforcement (4 profiles) |
| `public/index.html` | 7-tab UI with dark theme |
| `utils/` | Cache, storage, logging, validation |
| `utils/hdr.js` | HDR/16-bit color science |
| `utils/integrations.js` | Multi-format export |
| `scripts/batch_render.js` | Parallel batch processor |
| `tests/` | Jest test suite |

## Why ShotWeaver?

Generative models excel at detail, not structure. ShotWeaver inverts control: **you lock composition, we handle aesthetics**. This enables:

- **Reproducible E-Commerce** - Same seed = identical product photos at scale
- **Brand Consistency** - Enforced color palettes and camera angles
- **Batch Workflows** - Render multiple images from CSV
- **Professional Export** - Figma, timelines, color science, LUTs for designers

Built to show how FIBO's deterministic model powers real production workflows.
