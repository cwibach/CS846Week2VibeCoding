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

test('authenticated user can like and unlike a post', async () => {
  const agent = request.agent(app);
  await agent.post('/register').send({ username: 'liker', password: 'pw' });
  await agent.post('/login').send({ username: 'liker', password: 'pw' });

  // create a post as same user
  const postRes = await agent.post('/post').send({ content: 'Likeable post' });
  expect(postRes.statusCode).toBe(201);
  const postId = postRes.body.postId;

  // like
  let res = await agent.post(`/posts/${postId}/like`).send();
  expect(res.statusCode).toBe(200);
  expect(res.body.liked).toBe(true);
  expect(res.body.likesCount).toBe(1);

  // like again -> unlike
  res = await agent.post(`/posts/${postId}/like`).send();
  expect(res.statusCode).toBe(200);
  expect(res.body.liked).toBe(false);
  expect(res.body.likesCount).toBe(0);
});