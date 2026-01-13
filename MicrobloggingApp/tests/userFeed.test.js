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

test('per-user feed returns only that user posts in desc order', async () => {
  const u1 = await User.create({ username: 'alice', password: 'p' });
  const u2 = await User.create({ username: 'bob', password: 'p' });

  await Post.create({ content: 'a1', user: u1._id, createdAt: new Date(Date.now() - 3000) });
  await Post.create({ content: 'b1', user: u2._id, createdAt: new Date(Date.now() - 2000) });
  await Post.create({ content: 'a2', user: u1._id, createdAt: new Date(Date.now() - 1000) });

  const res = await request(app).get('/api/users/alice/posts').expect(200);
  const contents = res.body.posts.map(p => p.content);
  expect(contents).toEqual(['a2','a1']);
  expect(res.body.user.username).toBe('alice');
});

test('profile page renders and includes user posts', async () => {
  const u = await User.create({ username: 'charlie', password: 'p' });
  await Post.create({ content: 'c1', user: u._id });
  await Post.create({ content: 'c2', user: u._id });

  const res = await request(app).get('/user/charlie').expect(200);
  expect(res.text).toContain('Profile: charlie');
  expect(res.text).toContain('c2');
  expect(res.text).toContain('c1');
});