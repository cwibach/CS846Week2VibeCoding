const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../server');
const { User, Post } = require('../models');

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

test('feed returns posts in descending chronological order', async () => {
  const u1 = await User.create({ username: 'u1', password: 'p' });
  const u2 = await User.create({ username: 'u2', password: 'p' });

  // create posts with explicit timestamps
  const now = Date.now();
  await Post.create({ content: 'first', user: u1._id, createdAt: new Date(now - 3000) });
  await Post.create({ content: 'second', user: u2._id, createdAt: new Date(now - 2000) });
  await Post.create({ content: 'third', user: u1._id, createdAt: new Date(now - 1000) });

  const res = await request(app).get('/api/feed').expect(200);
  const contents = res.body.posts.map(p => p.content);
  expect(contents).toEqual(['third', 'second', 'first']);
});

test('feed supports pagination', async () => {
  const u = await User.create({ username: 'p', password: 'p' });
  const toCreate = [];
  for (let i = 0; i < 25; i++) toCreate.push({ content: `post-${i}`, user: u._id, createdAt: new Date(Date.now() - i * 1000) });
  await Post.create(toCreate);

  const res1 = await request(app).get('/api/feed?limit=10&page=1').expect(200);
  expect(res1.body.posts.length).toBe(10);
  expect(res1.body.posts[0].content).toBe('post-0');

  const res2 = await request(app).get('/api/feed?limit=10&page=2').expect(200);
  expect(res2.body.posts.length).toBe(10);
  expect(res2.body.posts[0].content).toBe('post-10');

  const res3 = await request(app).get('/api/feed?limit=10&page=3').expect(200);
  expect(res3.body.posts.length).toBe(5);
});