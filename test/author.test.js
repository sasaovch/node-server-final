const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../server');

let server;
let base;

before(async () => {
  server = createApp({
    AUTHOR_LOGIN: 'demo-student',
    AUTHOR_FULL_NAME: 'Тестовый Студент',
    API_TOKEN: 'demo-test-only'
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
});

test('public login is plain text', async () => {
  const response = await fetch(base + '/login/');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/plain\b/);
  assert.equal(await response.text(), 'demo-student');
});

test('valid Bearer credentials return the configured author as JSON', async () => {
  const response = await fetch(base + '/api/author/', {
    headers: { Authorization: 'Bearer demo-test-only' }
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/json\b/);
  assert.deepEqual(await response.json(), { login: 'demo-student', fullName: 'Тестовый Студент' });
});

for (const authorization of [undefined, 'Bearer incorrect', 'Basic demo-test-only']) {
  test('author rejects credentials: ' + authorization, async () => {
    const response = await fetch(base + '/api/author/', {
      headers: authorization ? { Authorization: authorization } : {}
    });
    assert.equal(response.status, 401);
    assert.match(response.headers.get('content-type'), /^application\/json\b/);
    assert.equal(typeof (await response.json()).error, 'string');
  });
}
