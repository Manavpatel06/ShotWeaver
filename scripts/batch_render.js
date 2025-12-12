// Improved batch runner with parallel processing, error recovery, and progress tracking
require('dotenv').config();
const fs = require('fs');
const path = require('path');

const BRIA = process.env.BRIA_BASE_URL || 'https://engine.prod.bria-api.com/v2';
const API_TOKEN = process.env.BRIA_API_TOKEN;
const CONCURRENCY = parseInt(process.env.BATCH_CONCURRENCY || 3, 10);

if (!API_TOKEN) throw new Error('Set BRIA_API_TOKEN in your environment');

async function toStructured(prompt) {
  const r = await fetch(`${BRIA}/structured_prompt/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api_token': API_TOKEN },
    body: JSON.stringify({ prompt, sync: true })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j));
  return j.result; // { seed, structured_prompt }
}

async function generate(structured_prompt, seed) {
  const r = await fetch(`${BRIA}/image/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api_token': API_TOKEN },
    body: JSON.stringify({ structured_prompt, seed, sync: true })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j));
  return j.result; // { image_url, seed, structured_prompt }
}

// Simple queue for parallel processing
class Queue {
  constructor(concurrency) {
    this.concurrency = concurrency;
    this.running = 0;
    this.queue = [];
  }

  async add(task) {
    return new Promise((resolve, reject) => {
      this.queue.push({ task, resolve, reject });
      this.process();
    });
  }

  async process() {
    while (this.running < this.concurrency && this.queue.length > 0) {
      this.running++;
      const { task, resolve, reject } = this.queue.shift();
      try {
        const result = await task();
        resolve(result);
      } catch (e) {
        reject(e);
      } finally {
        this.running--;
        this.process();
      }
    }
  }
}

(async () => {
  const csvPath = process.argv[2];
  if (!csvPath) {
    console.log('Usage: node scripts/batch_render.js examples/shotlist.csv');
    process.exit(1);
  }

  if (!fs.existsSync(csvPath)) {
    console.error(`File not found: ${csvPath}`);
    process.exit(1);
  }

  const rows = fs.readFileSync(csvPath, 'utf8').trim().split('\n').slice(1);
  if (rows.length === 0) {
    console.log('No data rows in CSV');
    process.exit(0);
  }

  const baseSeed = 4242;
  const results = [];
  const errors = [];
  const queue = new Queue(CONCURRENCY);

  console.log(`\n🚀 Starting batch render: ${rows.length} items with concurrency=${CONCURRENCY}`);
  const startTime = Date.now();

  const tasks = rows.map((row, i) => {
    return async () => {
      const [sku, prompt] = row.split(/,(.+)/);
      const cleanSku = sku.trim();
      const cleanPrompt = prompt?.replace(/^"|"$/g, '').trim() || '';

      console.log(`[${i + 1}/${rows.length}] Processing ${cleanSku}...`);

      try {
        const s = await toStructured(cleanPrompt);
        const g = await generate(s.structured_prompt, baseSeed + i);

        const manifest = {
          sku: cleanSku,
          seed: g.seed,
          image_url: g.image_url,
          structured_prompt: g.structured_prompt
        };

        results.push(manifest);
        const outDir = path.join(path.dirname(csvPath), 'renders');
        if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

        const out = path.join(outDir, `${cleanSku}_${Date.now()}.json`);
        fs.writeFileSync(out, JSON.stringify(manifest, null, 2));

        console.log(`✅ ${cleanSku} → ${g.image_url} (seed ${g.seed})`);
      } catch (e) {
        const errorMsg = `Error processing ${cleanSku}: ${e.message}`;
        console.error(`❌ ${errorMsg}`);
        errors.push({ sku: cleanSku, error: String(e) });
      }
    };
  });

  // Queue all tasks
  await Promise.all(tasks.map(t => queue.add(t)));

  const duration = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log(`\n📊 Batch complete in ${duration}s`);
  console.log(`   ✅ Successful: ${results.length}`);
  console.log(`   ❌ Failed: ${errors.length}`);

  if (errors.length > 0) {
    console.log('\n⚠️  Errors:');
    errors.forEach(e => console.log(`   - ${e.sku}: ${e.error}`));
  }

  // Save summary
  const summaryPath = path.join(path.dirname(csvPath), `batch_summary_${Date.now()}.json`);
  fs.writeFileSync(summaryPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    csvPath,
    totalItems: rows.length,
    successful: results.length,
    failed: errors.length,
    durationSeconds: parseFloat(duration),
    results,
    errors
  }, null, 2));

  console.log(`\n📝 Summary saved to ${summaryPath}`);
  process.exit(errors.length > 0 ? 1 : 0);
})().catch(e => {
  console.error('Fatal error:', e);
  process.exit(1);
});
