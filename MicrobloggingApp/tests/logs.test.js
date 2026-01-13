jest.setTimeout(20000);
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../server');
const { exportLogs } = require('../scripts/export_logs');

let mongoServer;

const logFile = path.join(__dirname, '..', 'logs', 'app.log');
const mdFile = path.join(__dirname, '..', 'logs', 'app.md');

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(() => {
  if (fs.existsSync(logFile)) fs.unlinkSync(logFile);
  if (fs.existsSync(mdFile)) fs.unlinkSync(mdFile);
  // clear DB
  return Promise.all(Object.keys(mongoose.connection.collections).map(async (key) => {
    await mongoose.connection.collections[key].deleteMany({});
  }));
});

test('logs are written and can be exported', async () => {
  await request(app).post('/register').send({ username: 'frank', password: 'p' });
  await request(app).post('/post').send({ content: 'Test log', userId: (await request(app).post('/register').send({ username: 'g', password: 'p' })).body.userId });

  // wait for file to appear (poll)
  const waitFor = (fn, timeout = 5000, interval = 100) => new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      try {
        if (fn()) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() - start > timeout) {
          clearInterval(timer);
          reject(new Error('timeout'));
        }
      } catch (e) {
        clearInterval(timer);
        reject(e);
      }
    }, interval);
  });

  // ensure a direct log is written (forces file transport to create file)
  const logger = require('../logger');
  logger.info('test_write', { test: true });

  await waitFor(() => fs.existsSync(logFile), 5000);
  const lines = fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  expect(lines.length).toBeGreaterThanOrEqual(2);

  // Export to markdown
  exportLogs();
  await waitFor(() => fs.existsSync(mdFile), 2000);
  const md = fs.readFileSync(mdFile, 'utf8');
  expect(md).toContain('# Application Logs');
});