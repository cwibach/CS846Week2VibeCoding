const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../server');
const { Post } = require('../models');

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

test('authenticated user can reply to a post and replies are returned', async () => {
  const agent = request.agent(app);
  await agent.post('/register').send({ username: 'replier', password: 'pw' });
  await agent.post('/login').send({ username: 'replier', password: 'pw' });

  const postRes = await agent.post('/post').send({ content: 'Replyable post' });
  expect(postRes.statusCode).toBe(201);
  const postId = postRes.body.postId;

  const replyRes = await agent.post(`/posts/${postId}/reply`).send({ content: 'Nice post' });
  expect(replyRes.statusCode).toBe(201);

  const getRes = await request(app).get(`/api/posts/${postId}`).expect(200);
  expect(getRes.body.replies).toHaveLength(1);
  expect(getRes.body.replies[0].content).toBe('Nice post');
});

test('replying to non-existent post returns 404', async () => {
  const agent = request.agent(app);
  await agent.post('/register').send({ username: 'r2', password: 'pw' });
  await agent.post('/login').send({ username: 'r2', password: 'pw' });
  const res = await agent.post(`/posts/${new mongoose.Types.ObjectId()}/reply`).send({ content: 'x' });
  expect(res.statusCode).toBe(404);
});