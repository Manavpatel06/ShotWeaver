// utils/cache.js
// Simple in-memory cache for structured prompts

const crypto = require('crypto');

class Cache {
  constructor(ttl = 3600000) { // 1 hour default
    this.cache = new Map();
    this.ttl = ttl;
  }

  hash(text) {
    return crypto.createHash('md5').update(text).digest('hex');
  }

  set(key, value) {
    const hash = this.hash(key);
    const expiresAt = Date.now() + this.ttl;
    this.cache.set(hash, { value, expiresAt });
  }

  get(key) {
    const hash = this.hash(key);
    const entry = this.cache.get(hash);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(hash);
      return null;
    }
    return entry.value;
  }

  clear() {
    this.cache.clear();
  }

  stats() {
    return { size: this.cache.size, ttl: this.ttl };
  }
}

module.exports = new Cache(parseInt(process.env.CACHE_TTL || 3600000, 10));
