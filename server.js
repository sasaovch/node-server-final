const path = require('node:path');
const express = require('express');

const { taskRoutes } = require('./tasks');

function createApp(env) {
  for (const name of ['AUTHOR_LOGIN', 'AUTHOR_FULL_NAME', 'API_TOKEN']) {
    if (!env[name]?.trim()) throw new Error('Missing configuration: ' + name);
  }

  const app = express();
  app.get('/login/', (req, res) => res.type('text/plain').send(env.AUTHOR_LOGIN));
  app.use('/api', (req, res, next) => {
    const credentials = /^Bearer +([^\s]+)$/i.exec(req.get('Authorization') || '');
    if (credentials?.[1] !== env.API_TOKEN) {
      return res.set('WWW-Authenticate', 'Bearer').status(401).json({ error: 'Неверный или отсутствующий токен.' });
    }
    next();
  });
  app.get('/api/author/', (req, res) => {
    res.json({ login: env.AUTHOR_LOGIN, fullName: env.AUTHOR_FULL_NAME });
  });
  app.use('/api/tasks', taskRoutes(env));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден.' }));
  app.use(express.static(path.join(__dirname, 'public')));
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createApp(process.env).listen(port, '127.0.0.1', () => {
    console.log('Listening on http://127.0.0.1:' + port);
  });
}

module.exports = { createApp };
