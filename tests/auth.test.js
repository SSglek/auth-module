const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { initDb, closeDb } = require('../src/db');
const app = require('../src/app');

let server;
let baseUrl;

before(async () => {
  await initDb(':memory:');
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) server.close();
  await closeDb();
});

test('GET /health повертає статус OK та стан БД', async () => {
  const res = await fetch(`${baseUrl}/health`);
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.status, 'OK');
  assert.strictEqual(data.database.connected, true);
});

test('POST /api/auth/register успішно реєструє нового користувача', async () => {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'petryk_ivan',
      email: 'petryk@example.com',
      password: 'Password123',
      confirmPassword: 'Password123'
    })
  });
  const data = await res.json();
  assert.strictEqual(res.status, 201);
  assert.strictEqual(data.user.email, 'petryk@example.com');
});

test('POST /api/auth/register блокує повторну реєстрацію того ж email', async () => {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'petryk_ivan_2',
      email: 'petryk@example.com',
      password: 'Password123',
      confirmPassword: 'Password123'
    })
  });
  assert.strictEqual(res.status, 409);
});

test('POST /api/auth/login повертає JWT при вірному паролі та 401 при хибному', async () => {
  const badRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      login: 'petryk@example.com',
      password: 'WrongPassword'
    })
  });
  assert.strictEqual(badRes.status, 401);

  const okRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      login: 'petryk@example.com',
      password: 'Password123'
    })
  });
  const okData = await okRes.json();
  assert.strictEqual(okRes.status, 200);
  assert.ok(okData.token);
});
