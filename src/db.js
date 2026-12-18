const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const logger = require('./logger');

let dbInstance = null;

async function initDb(customPath) {
  if (dbInstance) return dbInstance;

  const dbPath = customPath || process.env.DB_PATH || './data/auth.db';
  const dbDir = path.dirname(dbPath);

  if (dbPath !== ':memory:' && !fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  dbInstance = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  await dbInstance.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  logger.info('DB_INIT', `Базу даних SQLite ініціалізовано (${dbPath})`);
  return dbInstance;
}

function getDb() {
  if (!dbInstance) {
    throw new Error('База даних ще не ініціалізована');
  }
  return dbInstance;
}

async function closeDb() {
  if (dbInstance) {
    await dbInstance.close();
    dbInstance = null;
  }
}

module.exports = { initDb, getDb, closeDb };
