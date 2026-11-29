import pg from 'pg';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';

const { Pool } = pg;

let pool = null;
let cloudEnabled = false;
let dbDirtyTimer = null;
let isBackingUpDb = false;
const authFileHashes = new Map();

function getPool() {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url || process.env.NODE_ENV === 'test') return null;

  // Render internal URLs (e.g. @dpg-xxx-a/dbname) do not use TLS; external URLs (.render.com) require TLS
  const needsSsl = /\.render\.com|\.neon\.tech|sslmode=require/i.test(url);
  pool = new Pool({
    connectionString: url,
    ssl: needsSsl ? { rejectUnauthorized: false } : false,
    max: 3,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 6000
  });

  pool.on('error', (err) => {
    console.warn('⚠️ CloudSync Postgres pool warning:', err.message);
  });

  return pool;
}

export const CloudSync = {
  isEnabled() {
    return cloudEnabled;
  },

  /**
   * Runs BEFORE better-sqlite3 opens crm.db and BEFORE Baileys reads auth_info_baileys!
   * Restores both SQLite database and WhatsApp multi-device session from Render PostgreSQL
   * so container restarts/redeploys NEVER wipe WhatsApp login or CRM leads!
   */
  async restoreOnBoot(storagePaths) {
    const p = getPool();
    if (!p) return { enabled: false };

    try {
      await p.query(`
        CREATE TABLE IF NOT EXISTS wa_auth_files (
          filename TEXT PRIMARY KEY,
          content TEXT NOT NULL,
          updated_at BIGINT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sqlite_snapshots (
          snap_key TEXT PRIMARY KEY,
          gz_bytes BYTEA NOT NULL,
          updated_at BIGINT NOT NULL
        );
      `);
      cloudEnabled = true;

      // 1. Restore SQLite crm.db if missing or empty on ephemeral container boot
      const localDbExists = fs.existsSync(storagePaths.dbPath) && fs.statSync(storagePaths.dbPath).size > 16384;
      if (!localDbExists) {
        const snapRes = await p.query('SELECT gz_bytes, updated_at FROM sqlite_snapshots WHERE snap_key = $1', ['crm_db']);
        if (snapRes.rows.length > 0 && snapRes.rows[0].gz_bytes) {
          const rawDbBuffer = zlib.gunzipSync(snapRes.rows[0].gz_bytes);
          fs.mkdirSync(path.dirname(storagePaths.dbPath), { recursive: true });
          fs.writeFileSync(storagePaths.dbPath, rawDbBuffer);
          console.log(`☁️ [CloudSync] Restored SQLite crm.db (${Math.round(rawDbBuffer.length / 1024)} KB) from Render PostgreSQL!`);
        }
      }

      // 2. Restore Baileys WhatsApp auth files if creds.json is missing locally
      const credsPath = path.join(storagePaths.authDir, 'creds.json');
      if (!fs.existsSync(credsPath)) {
        const authRes = await p.query('SELECT filename, content FROM wa_auth_files');
        if (authRes.rows.length > 0) {
          fs.mkdirSync(storagePaths.authDir, { recursive: true });
          for (const row of authRes.rows) {
            const safeName = path.basename(row.filename);
            const fullPath = path.join(storagePaths.authDir, safeName);
            fs.writeFileSync(fullPath, row.content, 'utf8');
            const h = crypto.createHash('sha1').update(row.content).digest('hex');
            authFileHashes.set(safeName, h);
          }
          console.log(`☁️ [CloudSync] Restored ${authRes.rows.length} WhatsApp Baileys auth files from Render PostgreSQL!`);
        }
      }

      return { enabled: true };
    } catch (err) {
      console.warn('⚠️ [CloudSync] Boot restore skipped:', err.message);
      return { enabled: false, error: err.message };
    }
  },

  /**
   * Incrementally sync changed/deleted files in auth_info_baileys to PostgreSQL
   */
  async syncAuthDir(authDir) {
    if (!cloudEnabled) return;
    const p = getPool();
    if (!p || !fs.existsSync(authDir)) return;

    try {
      const files = fs.readdirSync(authDir).filter(f => f.endsWith('.json'));
      const currentSet = new Set(files);

      for (const file of files) {
        const fullPath = path.join(authDir, file);
        let content;
        try {
          content = fs.readFileSync(fullPath, 'utf8');
        } catch {
          continue;
        }
        if (!content) continue;
        const hash = crypto.createHash('sha1').update(content).digest('hex');
        if (authFileHashes.get(file) === hash) continue;

        await p.query(
          `INSERT INTO wa_auth_files (filename, content, updated_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (filename) DO UPDATE SET content = EXCLUDED.content, updated_at = EXCLUDED.updated_at`,
          [file, content, Date.now()]
        );
        authFileHashes.set(file, hash);
      }

      // Remove deleted signal pre-keys/sessions from cloud if removed locally
      for (const cachedFile of Array.from(authFileHashes.keys())) {
        if (!currentSet.has(cachedFile)) {
          await p.query('DELETE FROM wa_auth_files WHERE filename = $1', [cachedFile]);
          authFileHashes.delete(cachedFile);
        }
      }
    } catch (err) {
      console.warn('⚠️ [CloudSync] Auth sync warning:', err.message);
    }
  },

  /**
   * Clear WhatsApp auth files in PostgreSQL ONLY when user explicitly logs out / unlinks WhatsApp
   */
  async clearWaAuth() {
    authFileHashes.clear();
    if (!cloudEnabled) return;
    const p = getPool();
    if (!p) return;
    try {
      await p.query('DELETE FROM wa_auth_files');
      console.log('☁️ [CloudSync] Cleared expired WhatsApp auth session from PostgreSQL.');
    } catch (err) {
      console.warn('⚠️ [CloudSync] Clear auth warning:', err.message);
    }
  },

  /**
   * Debounced non-blocking SQLite WAL hot-backup -> gzip -> PostgreSQL
   */
  scheduleDbBackup(dbInstance, delayMs = 15000) {
    if (!cloudEnabled || !dbInstance) return;
    if (dbDirtyTimer) return;
    dbDirtyTimer = setTimeout(async () => {
      dbDirtyTimer = null;
      await this.backupDbNow(dbInstance);
    }, delayMs);
  },

  async backupDbNow(dbInstance) {
    if (!cloudEnabled || !dbInstance || isBackingUpDb) return;
    const p = getPool();
    if (!p) return;

    isBackingUpDb = true;
    const tmpSnap = path.join(os.tmpdir(), `crm-cloud-${process.pid}.db`);
    try {
      await dbInstance.backup(tmpSnap);
      const rawBytes = fs.readFileSync(tmpSnap);
      const gzBytes = zlib.gzipSync(rawBytes, { level: 6 });
      await p.query(
        `INSERT INTO sqlite_snapshots (snap_key, gz_bytes, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (snap_key) DO UPDATE SET gz_bytes = EXCLUDED.gz_bytes, updated_at = EXCLUDED.updated_at`,
        ['crm_db', gzBytes, Date.now()]
      );
      try { fs.unlinkSync(tmpSnap); } catch { /* ignore */ }
    } catch (err) {
      console.warn('⚠️ [CloudSync] DB snapshot warning:', err.message);
    } finally {
      isBackingUpDb = false;
    }
  },

  async flushAllBeforeExit(dbInstance, authDir) {
    if (!cloudEnabled) return;
    if (dbDirtyTimer) {
      clearTimeout(dbDirtyTimer);
      dbDirtyTimer = null;
    }
    await Promise.allSettled([
      this.syncAuthDir(authDir),
      this.backupDbNow(dbInstance)
    ]);
  }
};
