// utils/storage.js
// Persistent history and parameter pack storage with SQLite

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const logger = require('./logger');

const dataDir = './data';
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'shotweaver.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    logger.error('Database connection failed', { error: err.message });
  } else {
    logger.info('Database connected', { path: dbPath });
    initializeSchema();
  }
});

// Initialize schema
function initializeSchema() {
  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS render_history (
        id TEXT PRIMARY KEY,
        ts TEXT NOT NULL,
        seed INTEGER,
        image_url TEXT,
        structured_prompt TEXT,
        sku TEXT,
        policy_note TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS parameter_packs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        pack_data TEXT NOT NULL,
        tags TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    db.run(`CREATE INDEX IF NOT EXISTS idx_history_ts ON render_history(ts DESC)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_history_sku ON render_history(sku)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_packs_name ON parameter_packs(name)`);
  });
}

// Promisify database operations
function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

// History operations
const history = {
  add: async (historyItem) => {
    try {
      await dbRun(
        `INSERT INTO render_history (id, ts, seed, image_url, structured_prompt, sku, policy_note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          historyItem.id,
          historyItem.ts,
          historyItem.seed,
          historyItem.image_url,
          historyItem.structured_prompt,
          historyItem.sku || null,
          historyItem.policy_note ? JSON.stringify(historyItem.policy_note) : null
        ]
      );
      logger.info('History item saved', { id: historyItem.id });
      return true;
    } catch (e) {
      logger.error('Failed to save history', { error: e.message });
      return false;
    }
  },

  getAll: async (limit = 100, offset = 0) => {
    try {
      const rows = await dbAll(
        `SELECT * FROM render_history ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [limit, offset]
      );
      return rows.map(row => ({
        ...row,
        policy_note: row.policy_note ? JSON.parse(row.policy_note) : null
      }));
    } catch (e) {
      logger.error('Failed to fetch history', { error: e.message });
      return [];
    }
  },

  getById: async (id) => {
    try {
      const row = await dbGet('SELECT * FROM render_history WHERE id = ?', [id]);
      if (row) {
        row.policy_note = row.policy_note ? JSON.parse(row.policy_note) : null;
      }
      return row;
    } catch (e) {
      logger.error('Failed to fetch history item', { error: e.message });
      return null;
    }
  },

  getCount: async () => {
    try {
      const result = await dbGet('SELECT COUNT(*) as count FROM render_history');
      return result.count;
    } catch (e) {
      logger.error('Failed to get history count', { error: e.message });
      return 0;
    }
  },

  deleteBySku: async (sku) => {
    try {
      const result = await dbRun('DELETE FROM render_history WHERE sku = ?', [sku]);
      logger.info('History items deleted', { sku, count: result.changes });
      return result.changes;
    } catch (e) {
      logger.error('Failed to delete history', { error: e.message });
      return 0;
    }
  },

  clear: async () => {
    try {
      await dbRun('DELETE FROM render_history');
      logger.info('History cleared');
      return true;
    } catch (e) {
      logger.error('Failed to clear history', { error: e.message });
      return false;
    }
  }
};

// Parameter pack operations
const packs = {
  save: async (pack) => {
    try {
      await dbRun(
        `INSERT OR REPLACE INTO parameter_packs (id, name, description, pack_data, tags)
         VALUES (?, ?, ?, ?, ?)`,
        [
          pack.id || `pack_${Date.now()}`,
          pack.name,
          pack.description || null,
          JSON.stringify(pack.data),
          pack.tags ? JSON.stringify(pack.tags) : null
        ]
      );
      logger.info('Parameter pack saved', { name: pack.name });
      return true;
    } catch (e) {
      logger.error('Failed to save parameter pack', { error: e.message });
      return false;
    }
  },

  getAll: async () => {
    try {
      const rows = await dbAll('SELECT * FROM parameter_packs ORDER BY name');
      return rows.map(row => ({
        ...row,
        pack_data: JSON.parse(row.pack_data),
        tags: row.tags ? JSON.parse(row.tags) : []
      }));
    } catch (e) {
      logger.error('Failed to fetch parameter packs', { error: e.message });
      return [];
    }
  },

  getByName: async (name) => {
    try {
      const row = await dbGet('SELECT * FROM parameter_packs WHERE name = ?', [name]);
      if (row) {
        row.pack_data = JSON.parse(row.pack_data);
        row.tags = row.tags ? JSON.parse(row.tags) : [];
      }
      return row;
    } catch (e) {
      logger.error('Failed to fetch parameter pack', { error: e.message });
      return null;
    }
  },

  delete: async (name) => {
    try {
      const result = await dbRun('DELETE FROM parameter_packs WHERE name = ?', [name]);
      logger.info('Parameter pack deleted', { name });
      return result.changes > 0;
    } catch (e) {
      logger.error('Failed to delete parameter pack', { error: e.message });
      return false;
    }
  }
};

module.exports = { history, packs, db };
