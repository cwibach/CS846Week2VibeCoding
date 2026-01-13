const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { User, Post } = require('../models');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/microblogging';

async function seed() {
  await mongoose.connect(MONGODB_URI);
  console.log('Connected to', MONGODB_URI);

  // Clear existing demo data (be careful)
  await Post.deleteMany({});
  await User.deleteMany({});

  const users = [
    { username: 'alice', password: 'password' },
    { username: 'bob', password: 'password' },
    { username: 'carol', password: 'password' }
  ];

  const created = [];
  for (const u of users) {
    const hash = await bcrypt.hash(u.password, 10);
    const user = await User.create({ username: u.username, password: hash });
    created.push({ username: user.username, id: user._id.toString(), password: u.password });
  }

  const now = Date.now();
  const posts = [
    { content: 'Hello from Alice!', user: created[0].id, createdAt: new Date(now - 1000 * 60 * 60) },
    { content: 'A quick note from Bob', user: created[1].id, createdAt: new Date(now - 1000 * 60 * 30) },
    { content: 'Carol joining the conversation', user: created[2].id, createdAt: new Date(now - 1000 * 60 * 10) },
    { content: 'Another Alice post', user: created[0].id, createdAt: new Date(now - 1000 * 60 * 5) }
  ];

  for (const p of posts) {
    await Post.create({ content: p.content, user: p.user, createdAt: p.createdAt });
  }

  console.log('Seed complete. Created users:');
  created.forEach(u => console.log(` - ${u.username} / password: ${u.password}`));

  await mongoose.disconnect();
  console.log('Disconnected');
}

seed().catch(err => {
  console.error('Seed failed', err);
  process.exit(1);
});