# Microblogging Demo

Almost all of this code was created using the Raptor-mini model in GitHub Copilot. There are major issues, but this is a good starting point for the comparison.
Simple microblogging web app (class project/demo) that lets users register, login, post short updates, like posts, and reply (one-level replies).

## Features ✅
- User registration and login (session-based)
- Post short text updates (280 char limit)
- Global chronological feed
- Like/unlike posts
- One-level replies to posts
- Server-rendered UI using EJS
- Logging (Winston) and log export script
- Tests with Jest + Supertest + mongodb-memory-server

## Tech stack
- Node.js + Express
- MongoDB + Mongoose
- EJS templates
- Jest, Supertest (tests)
- Winston (logging)

## Quick start
Prereqs: Node.js (18+ recommended) and npm. For running the server you need MongoDB running locally (or set `MONGODB_URI`).

1. Install deps

   npm install

2. Configure (optional)

   - `MONGODB_URI` — MongoDB connection string (defaults to `mongodb://localhost:27017/microblogging`)
   - `SESSION_SECRET` — secret for express-session (defaults to `dev-secret`)

3. Seed demo data (optional)

   npm run seed

4. Run tests

   npm test

5. Run server (development)

   node MicrobloggingApp/server.js

   Open http://localhost:3000

## Useful scripts
- `npm test` — run test suite
- `npm run coverage` — collect coverage
- `npm run logs:export` — export logs to Markdown (reads `MicrobloggingApp/logs/app.log`)
- `npm run seed` — populate demo users/posts

## Notes & Next steps
- Production hardening needed (persistent session store, helmet, rate limiting, input sanitization)
- UI improvements: AJAX for likes/replies, better UX feedback

---
Project generated as part of an exercise. Replace content and license/author details as appropriate.
