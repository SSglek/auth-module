const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { getDb } = require('./db');
const logger = require('./logger');

const app = express();

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_dev_secret_key_2026';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '2h';

// Метрики моніторингу
const metrics = {
  totalRequests: 0,
  registerSuccess: 0,
  loginSuccess: 0,
  authFailed: 0
};

// Базові заголовки безпеки та CORS
app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(cors());
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use((req, res, next) => {
  metrics.totalRequests += 1;
  next();
});

// Обмеження частоти запитів для захисту від перебору паролів (Brute-force)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Забагато спроб запиту. Спробуйте пізніше через 15 хвилин.' }
});

// Регулярні вирази та утиліти санітизації
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;

function sanitizeInput(str) {
  if (typeof str !== 'string') return '';
  return str.trim().replace(/[<>]/g, '');
}

function getClientIp(req) {
  return req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
}

// Middleware перевірки JWT токена
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Токен доступу відсутній' });
  }

  jwt.verify(token, JWT_SECRET, (err, payload) => {
    if (err) {
      return res.status(403).json({ error: 'Недійсний або прострочений токен' });
    }
    req.user = payload;
    next();
  });
}

// 1. Службова точка діагностики та моніторингу
app.get('/health', async (req, res) => {
  try {
    const db = getDb();
    const row = await db.get('SELECT COUNT(*) as usersCount FROM users');
    const mem = process.memoryUsage();

    res.json({
      status: 'OK',
      service: 'Auth-модуль (ІПЗ-41)',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      database: {
        connected: true,
        registeredUsers: row.usersCount
      },
      memoryMB: {
        rss: +(mem.rss / 1024 / 1024).toFixed(2),
        heapUsed: +(mem.heapUsed / 1024 / 1024).toFixed(2)
      },
      metrics
    });
  } catch (err) {
    logger.error('HEALTH_CHECK_FAIL', err.message);
    res.status(500).json({ status: 'ERROR', error: 'Помилка з\'єднання з БД' });
  }
});

// 2. Реєстрація користувача
app.post('/api/auth/register', authLimiter, async (req, res) => {
  const ip = getClientIp(req);
  try {
    const username = sanitizeInput(req.body.username);
    const email = sanitizeInput(req.body.email).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!username || !email || !password || !confirmPassword) {
      metrics.authFailed += 1;
      logger.warn('REGISTER_VALIDATION_FAIL', `IP=${ip} | Порожні обов'язкові поля`);
      return res.status(400).json({ error: 'Усі поля є обов\'язковими для заповнення.' });
    }

    if (!USERNAME_REGEX.test(username)) {
      metrics.authFailed += 1;
      logger.warn('REGISTER_VALIDATION_FAIL', `IP=${ip} | Некоректний логін: ${username}`);
      return res.status(400).json({
        error: 'Ім\'я користувача має містити від 3 до 30 символів (латинські літери, цифри або _).'
      });
    }

    if (!EMAIL_REGEX.test(email)) {
      metrics.authFailed += 1;
      logger.warn('REGISTER_VALIDATION_FAIL', `IP=${ip} | Некоректний email: ${email}`);
      return res.status(400).json({ error: 'Введіть коректну адресу електронної пошти.' });
    }

    if (password.length < 8) {
      metrics.authFailed += 1;
      logger.warn('REGISTER_VALIDATION_FAIL', `IP=${ip} | Короткий пароль для ${email}`);
      return res.status(400).json({ error: 'Пароль повинен містити щонайменше 8 символів.' });
    }

    if (password !== confirmPassword) {
      metrics.authFailed += 1;
      logger.warn('REGISTER_VALIDATION_FAIL', `IP=${ip} | Паролі не співпадають для ${email}`);
      return res.status(400).json({ error: 'Пароль та підтвердження пароля не співпадають.' });
    }

    const db = getDb();
    const existing = await db.get(
      'SELECT id FROM users WHERE email = ? OR username = ?',
      [email, username]
    );

    if (existing) {
      metrics.authFailed += 1;
      logger.warn('REGISTER_DUPLICATE', `IP=${ip} | Спроба дублювання email=${email} або username=${username}`);
      return res.status(409).json({
        error: 'Користувач із такою електронною поштою або іменем вже зареєстрований.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const result = await db.run(
      'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
      [username, email, passwordHash]
    );

    metrics.registerSuccess += 1;
    logger.info('REGISTER_SUCCESS', `IP=${ip} | id=${result.lastID} | email=${email}`);

    res.status(201).json({
      message: 'Реєстрація пройшла успішно! Тепер ви можете увійти в систему.',
      user: {
        id: result.lastID,
        username,
        email
      }
    });
  } catch (err) {
    logger.error('REGISTER_ERROR', `IP=${ip} | ${err.message}`);
    res.status(500).json({ error: 'Внутрішня помилка сервера під час реєстрації.' });
  }
});

// 3. Автентифікація (Вхід)
app.post('/api/auth/login', authLimiter, async (req, res) => {
  const ip = getClientIp(req);
  try {
    const login = sanitizeInput(req.body.login).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!login || !password) {
      metrics.authFailed += 1;
      logger.warn('LOGIN_VALIDATION_FAIL', `IP=${ip} | Не вказано логін або пароль`);
      return res.status(400).json({ error: 'Введіть електронну пошту (або логін) та пароль.' });
    }

    const db = getDb();
    const user = await db.get(
      'SELECT id, username, email, password_hash, created_at FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?',
      [login, login]
    );

    if (!user) {
      metrics.authFailed += 1;
      logger.warn('LOGIN_FAIL', `IP=${ip} | Невідомий користувач: ${login}`);
      return res.status(401).json({ error: 'Невірний логін або пароль.' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      metrics.authFailed += 1;
      logger.warn('LOGIN_FAIL', `IP=${ip} | Невірний пароль для email=${user.email}`);
      return res.status(401).json({ error: 'Невірний логін або пароль.' });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, email: user.email },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    metrics.loginSuccess += 1;
    logger.info('LOGIN_SUCCESS', `IP=${ip} | id=${user.id} | email=${user.email}`);

    res.json({
      message: 'Вхід виконано успішно!',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        created_at: user.created_at
      }
    });
  } catch (err) {
    logger.error('LOGIN_ERROR', `IP=${ip} | ${err.message}`);
    res.status(500).json({ error: 'Внутрішня помилка сервера під час входу.' });
  }
});

// 4. Отримання профілю поточного користувача
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const user = await db.get(
      'SELECT id, username, email, created_at FROM users WHERE id = ?',
      [req.user.id]
    );
    if (!user) {
      return res.status(404).json({ error: 'Користувача не знайдено.' });
    }
    res.json({ user });
  } catch (err) {
    logger.error('PROFILE_ERROR', err.message);
    res.status(500).json({ error: 'Помилка отримання профілю.' });
  }
});

// 5. Вихід із системи
app.post('/api/auth/logout', authenticateToken, (req, res) => {
  const ip = getClientIp(req);
  logger.info('LOGOUT', `IP=${ip} | email=${req.user.email}`);
  res.json({ message: 'Сесію завершено.' });
});

module.exports = app;
