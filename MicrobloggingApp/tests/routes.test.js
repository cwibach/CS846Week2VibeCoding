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
  await User.deleteMany({});
  await Post.deleteMany({});
});

test('registers a user successfully', async () => {
  const res = await request(app).post('/register').send({ username: 'alice', password: 'pass' });
  expect(res.statusCode).toBe(201);
  expect(res.body).toHaveProperty('userId');
  const user = await User.findOne({ username: 'alice' });
  expect(user).toBeTruthy();
});

test('registration fails with missing fields', async () => {
  const res = await request(app).post('/register').send({ username: 'bob' });
  expect(res.statusCode).toBe(400);
  expect(res.body).toHaveProperty('error');
});

test('prevents duplicate registration', async () => {
  await request(app).post('/register').send({ username: 'carol', password: 'p' });
  const res = await request(app).post('/register').send({ username: 'carol', password: 'p2' });
  expect(res.statusCode).toBe(409);
});

test('creates a post successfully', async () => {
  const agent = request.agent(app);
  const userRes = await agent.post('/register').send({ username: 'dave', password: 'p' });
  await agent.post('/login').send({ username: 'dave', password: 'p' });
  const res = await agent.post('/post').send({ content: 'Hello world' });
  expect(res.statusCode).toBe(201);
  expect(res.body).toHaveProperty('postId');
  const post = await Post.findOne({ content: 'Hello world' }).populate('user');
  expect(post).toBeTruthy();
  expect(post.user.username).toBe('dave');
});

test('post creation fails with too-long content', async () => {
  const userRes = await request(app).post('/register').send({ username: 'ed', password: 'p' });
  const userId = userRes.body.userId;
  const long = 'a'.repeat(300);
  const res = await request(app).post('/post').send({ content: long, userId });
  expect(res.statusCode).toBe(400);
  expect(res.body).toHaveProperty('error');
});