const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../server');
const { Log } = require('../models');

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

test('login and logout flow with session', async () => {
  const agent = request.agent(app);
  // register
  const reg = await agent.post('/register').send({ username: 'ana', password: 'pw' });
  expect(reg.statusCode).toBe(201);
  // login
  const login = await agent.post('/login').send({ username: 'ana', password: 'pw' });
  expect(login.statusCode).toBe(200);
  // create a post (should work with agent session)
  const post = await agent.post('/post').send({ content: 'session post' });
  expect(post.statusCode).toBe(201);
  // logout
  const lo = await agent.post('/logout');
  expect(lo.statusCode).toBe(200);
  // posting after logout should fail
  const post2 = await agent.post('/post').send({ content: 'session post 2' });
  expect(post2.statusCode).toBe(401);
});

test('login fails with bad password', async () => {
  const agent = request.agent(app);
  await agent.post('/register').send({ username: 'amy', password: 'pw' });
  const res = await agent.post('/login').send({ username: 'amy', password: 'wrong' });
  expect(res.statusCode).toBe(401);
});

test('login success is persisted in log collection', async () => {
  const agent = request.agent(app);
  await agent.post('/register').send({ username: 'ben', password: 'pw' });
  const res = await agent.post('/login').send({ username: 'ben', password: 'pw' });
  expect(res.statusCode).toBe(200);

  const logs = await Log.find({ log_category: 'login_attempt' }).lean();
  expect(logs.length).toBe(1);
  expect(logs[0].severity).toBe('info');
  expect(logs[0].info.username).toBe('ben');
  expect(logs[0].info.result).toBe('success');
});