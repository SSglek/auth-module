const fs = require('fs');
const path = require('path');

const LOG_DIR = process.env.LOG_DIR || './logs';
const MAX_SIZE = parseInt(process.env.LOG_MAX_SIZE_BYTES || '1048576', 10);

if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

const logFilePath = path.join(LOG_DIR, 'auth.log');

function rotateLogIfNeeded() {
  try {
    if (fs.existsSync(logFilePath)) {
      const stats = fs.statSync(logFilePath);
      if (stats.size >= MAX_SIZE) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const archivedPath = path.join(LOG_DIR, `auth-${timestamp}.log`);
        fs.renameSync(logFilePath, archivedPath);
      }
    }
  } catch (err) {
    console.error('Log rotation error:', err.message);
  }
}

function logEvent(level, eventType, details = '') {
  rotateLogIfNeeded();
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] [${level}] [${eventType}] ${details}\n`;
  process.stdout.write(line);
  try {
    fs.appendFileSync(logFilePath, line, 'utf8');
  } catch (err) {
    console.error('Failed to write log:', err.message);
  }
}

module.exports = {
  info: (type, details) => logEvent('INFO', type, details),
  warn: (type, details) => logEvent('WARN', type, details),
  error: (type, details) => logEvent('ERROR', type, details)
};
