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

test('register -> login -> post -> feed -> logout (HTML flow)', async () => {
  const agent = request.agent(app);

  // Register using form submit
  let res = await agent.post('/register').send({ username: 'tester', password: 'pw' });
  expect(res.statusCode).toBe(201);

  // Login using form submit
  res = await agent.post('/login').send({ username: 'tester', password: 'pw' });
  expect(res.statusCode).toBe(200);

  // Post via form (session preserved)
  res = await agent.post('/post').send({ content: 'Test post from webflow' });
  expect(res.statusCode).toBe(201);

  // View feed page and check that post appears in HTML
  res = await agent.get('/feed').expect(200);
  expect(res.text).toContain('Test post from webflow');

  // Logout
  res = await agent.post('/logout');
  expect(res.statusCode).toBe(200);

  // Attempt to post after logout should be unauthorized
  res = await agent.post('/post').send({ content: 'Should fail' });
  expect(res.statusCode).toBe(401);

  // Login again and post a second message
  res = await agent.post('/login').send({ username: 'tester', password: 'pw' });
  expect(res.statusCode).toBe(200);
  res = await agent.post('/post').send({ content: 'Second post after relogin' });
  expect(res.statusCode).toBe(201);

  // Feed should contain both posts (newest first)
  res = await agent.get('/feed').expect(200);
  expect(res.text).toContain('Second post after relogin');
  expect(res.text).toContain('Test post from webflow');

  // Final logout
  res = await agent.post('/logout');
  expect(res.statusCode).toBe(200);
});