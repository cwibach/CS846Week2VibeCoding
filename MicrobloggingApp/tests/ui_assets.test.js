jest.setTimeout(20000);
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../server');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

afterEach(async () => {
  return Promise.all(Object.keys(mongoose.connection.collections).map(async (key) => {
    await mongoose.connection.collections[key].deleteMany({});
  }));
});

test('static assets served', async () => {
  await request(app).get('/static/css/style.css').expect(200).expect('Content-Type', /css/);
  await request(app).get('/static/js/form.js').expect(200).expect('Content-Type', /javascript/);
});

test('form-based register redirects to feed', async () => {
  const agent = request.agent(app);
  const res = await agent.post('/register')
    .set('Content-Type', 'application/x-www-form-urlencoded')
    .send('username=formuser&password=pw');
  expect([302, 303]).toContain(res.statusCode);
  // follow redirect
  const feed = await agent.get('/feed').expect(200);
  expect(feed.text).toContain('Global Feed');
});