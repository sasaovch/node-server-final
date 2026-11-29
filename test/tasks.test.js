const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../server');

const net = require('node:net');

let server, base, rejectedConnections;
const rejectingDatabase = net.createServer(socket => {
  rejectedConnections++;
  socket.destroy();
});
const headers = { Authorization: 'Bearer test', 'Content-Type': 'application/json' };
before(async () => {
  rejectedConnections = 0;
  rejectingDatabase.listen(0, '127.0.0.1');
  await once(rejectingDatabase, 'listening');
  server = createApp({ API_TOKEN: 'test', AUTHOR_LOGIN: 'alice', AUTHOR_FULL_NAME: 'Alice',
    DATABASE_URL: 'postgresql://test:test@127.0.0.1:' + rejectingDatabase.address().port + '/unavailable' }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api/tasks/';
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await new Promise(resolve => rejectingDatabase.close(resolve));
});

test('invalid task input returns JSON error before storage access', async () => {
  for (const body of ['{', '{}', 'null', '[]', '{"title":" ","runId":"r"}',
    '{"title":4,"runId":"r"}', '{"title":"t","runId":"a/b"}',
    '{"title":"t","runId":"r","ownerLogin":"bob"}',
    JSON.stringify({title:'x'.repeat(201), runId:'r'}), JSON.stringify({title:'x', runId:'r'.repeat(65)})]) {
    const response = await fetch(base, { method: 'POST', headers, body });
    assert.equal(response.status, 400, body);
    assert.equal(typeof (await response.json()).error, 'string');
  }
});

test('task endpoints validate identifiers, require credentials and report unavailable storage', async () => {
  for (const [path, options, status] of [
    ['', {}, 401], ['', {method:'POST', body:'{'}, 401], ['abc/', {}, 401],
    ['', {headers}, 400], ['?runId=a&runId=b', {headers}, 400],
    ['?runId=a&other=b', {headers}, 400], ['abc/', {headers}, 400],
    ['?runId=r', {headers}, 503], ['b9231cb7-224a-46ad-9153-f73593716394/', {headers}, 503],
    ['', {method:'POST', headers, body:'{"title":"t","runId":"r"}'}, 503]
  ]) {
    const response = await fetch(base + path, options);
    assert.equal(response.status, status, path);
    assert.equal(typeof (await response.json()).error, 'string');
  }
  assert.equal(rejectedConnections, 3);
});

test('unknown authenticated API routes return a JSON error', async () => {
  const response = await fetch(new URL('/api/unknown', base), { headers });
  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type'), /^application\/json/);
  assert.equal(typeof (await response.json()).error, 'string');
});

test('missing database configuration never connects using PG environment defaults', async t => {
  t.mock.method(require('pg').Pool.prototype, 'query', () => {
    assert.fail('attempted to query PostgreSQL without DATABASE_URL');
  });
  for (const databaseUrl of [undefined, '', '  ']) {
    const app = createApp({ AUTHOR_LOGIN: 'alice', AUTHOR_FULL_NAME: 'Alice', API_TOKEN: 'test',
      DATABASE_URL: databaseUrl }).listen(0, '127.0.0.1');
    await once(app, 'listening');
    try {
      const url = 'http://127.0.0.1:' + app.address().port;
      assert.equal((await fetch(url + '/api/author/', { headers })).status, 200);
      for (const [path, options] of [
        ['?runId=r', {headers}], ['b9231cb7-224a-46ad-9153-f73593716394/', {headers}],
        ['', {method:'POST', headers, body:'{"title":"t","runId":"r"}'}]
      ]) {
        const response = await fetch(url + '/api/tasks/' + path, options);
        assert.equal(response.status, 503);
        assert.equal(typeof (await response.json()).error, 'string');
      }
    } finally {
      await new Promise(resolve => app.close(resolve));
    }
  }
  assert.equal(require('pg').Pool.prototype.query.mock.callCount(), 0);
});
