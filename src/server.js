require('dotenv').config();
const app = require('./app');
const { initDb, closeDb } = require('./db');
const logger = require('./logger');

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    await initDb();
    const server = app.listen(PORT, () => {
      logger.info('SERVER_START', `Сервер Auth-модуля запущено на http://localhost:${PORT}`);
    });

    const shutdown = async () => {
      logger.info('SERVER_STOP', 'Отримано сигнал зупинки сервера...');
      server.close(async () => {
        await closeDb();
        process.exit(0);
      });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    logger.error('SERVER_BOOT_ERROR', err.message);
    process.exit(1);
  }
}

start();
