const express = require('express');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');
const path = require('path');
const { User, Post, Reply, Log } = require('./models');
const bcrypt = require('bcryptjs');
const session = require('express-session');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use('/static', express.static(path.join(__dirname, 'public')));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Make currentUser available to templates
app.use((req, res, next) => {
    res.locals.currentUser = req.currentUser;
    next();
});

// Authorization log storage helper
const sanitizeForLog = value => {
    if (typeof value !== 'string') return '';
    return value.trim().replace(/[^a-zA-Z0-9@._\- ]+/g, '');
};

const recordLoginLog = async ({ log_category, severity, info }) => {
    try {
        const entry = new Log({
            log_category: sanitizeForLog(log_category),
            severity: ['info', 'warning', 'error'].includes(severity) ? severity : 'info',
            info,
        });
        await entry.save();
    } catch (err) {
        // keep app flow alive; fallback to existing logger for debug
        console.error('failed to persist login log', err);
    }
};

// Logging
const logger = require('./logger');
app.use((req, res, next) => {
    logger.info({ msg: 'http_request', method: req.method, path: req.path, body: req.body });
    next();
});

// Sessions (simple memory store for dev/tests; replace in production)
app.use(session({
    secret: process.env.SESSION_SECRET || 'dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, httpOnly: true, maxAge: 24 * 60 * 60 * 1000 }
}));

// Helper: attach current user to request if session exists
app.use(async (req, res, next) => {
    if (req.session && req.session.userId) {
        try {
            req.currentUser = await User.findById(req.session.userId);
        } catch (e) {
            req.currentUser = null;
        }
    }
    next();
});

// Only connect and start server when run directly
if (require.main === module) {
    mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/microblogging')
        .then(() => {
            console.log('MongoDB connected');
            app.listen(PORT, () => {
                console.log(`Server is running on http://localhost:${PORT}`);
            });
        })
        .catch(err => console.log(err));
}

// Routes
app.get('/', (req, res) => {
    res.redirect('/feed');
});

// Render register/login pages
app.get('/register', (req, res) => res.render('register'));
app.get('/login', (req, res) => res.render('login'));

module.exports = app; 

// User Registration Route
app.post('/register', async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) return res.status(400).json({ error: 'username and password required' });
        const existing = await User.findOne({ username });
        if (existing) return res.status(409).json({ error: 'username already exists' });
        const hash = await bcrypt.hash(password, 10);
        const newUser = new User({ username, password: hash });
        await newUser.save();
        logger.info('user_registered', { userId: newUser._id.toString(), username: newUser.username, ctype: req.get('Content-Type'), isForm: req.is('application/x-www-form-urlencoded') });
        // If submitted via HTML form, redirect to feed
        if (req.is('application/x-www-form-urlencoded')) return res.redirect('/feed');
        res.status(201).json({ message: 'User registered successfully', userId: newUser._id });
    } catch (err) {
        logger.error('register_error', { error: err.message, stack: err.stack });
        res.status(500).json({ error: 'internal server error' });
    }
});

// Login
app.post('/login', async (req, res) => {
    const rawUsername = req.body.username;
    const username = sanitizeForLog(rawUsername);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const clientInfo = { username, ip: req.ip, userAgent: req.get('User-Agent') || 'unknown' };

    if (!username || !password) {
        await recordLoginLog({
            log_category: 'login_attempt',
            severity: 'warning',
            info: { ...clientInfo, result: 'username and password required' }
        });
        return res.status(400).json({ error: 'username and password required' });
    }

    try {
        const user = await User.findOne({ username });
        if (!user) {
            await recordLoginLog({
                log_category: 'login_attempt',
                severity: 'warning',
                info: { ...clientInfo, result: 'invalid credentials' }
            });
            return res.status(401).json({ error: 'invalid credentials' });
        }

        const ok = await bcrypt.compare(password, user.password);
        if (!ok) {
            await recordLoginLog({
                log_category: 'login_attempt',
                severity: 'warning',
                info: { ...clientInfo, userId: user._id.toString(), result: 'invalid credentials' }
            });
            return res.status(401).json({ error: 'invalid credentials' });
        }

        req.session.userId = user._id;
        await recordLoginLog({
            log_category: 'login_attempt',
            severity: 'info',
            info: { ...clientInfo, userId: user._id.toString(), result: 'success' }
        });

        // If submitted via form, redirect
        if (req.is('application/x-www-form-urlencoded')) return res.redirect('/feed');
        res.json({ message: 'Logged in', userId: user._id });
    } catch (err) {
        await recordLoginLog({
            log_category: 'login_attempt',
            severity: 'error',
            info: { ...clientInfo, result: 'internal server error', error: sanitizeForLog(err.message || 'unknown') }
        });
        logger.error('login_error', { error: err.message, stack: err.stack });
        res.status(500).json({ error: 'internal server error' });
    }
});

// Logout
app.post('/logout', (req, res) => {
    const uid = req.session ? req.session.userId : null;
    if (req.session) {
        req.session.destroy(err => {
            if (err) {
                logger.error('logout_error', { error: err.message });
                return res.status(500).json({ error: 'could not log out' });
            }
            logger.info('user_logged_out', { userId: uid });
            res.json({ message: 'Logged out' });
        });
    } else {
        res.json({ message: 'No active session' });
    }
});

// Post Creation Route
app.post('/post', async (req, res) => {
    try {
        const { content } = req.body;
        if (!content) return res.status(400).json({ error: 'content required' });
        if (content.length > 280) return res.status(400).json({ error: 'content too long' });
        // require authenticated user
        if (!req.session || !req.session.userId) return res.status(401).json({ error: 'authentication required' });
        const user = await User.findById(req.session.userId);
        if (!user) return res.status(400).json({ error: 'invalid session user' });
        const newPost = new Post({ content, user: user._id });
        await newPost.save();
        logger.info('post_created', { postId: newPost._id.toString(), userId: user._id.toString() });
        if (req.is('application/x-www-form-urlencoded')) return res.redirect('/feed');
        res.status(201).json({ message: 'Post created successfully', postId: newPost._id });
    } catch (err) {
        logger.error('post_error', { error: err.message, stack: err.stack });
        res.status(500).json({ error: 'internal server error' });
    }
});

// API: Global feed (JSON) with pagination
app.get('/api/feed', async (req, res) => {
    try {
        const limit = Math.min(parseInt(req.query.limit || '20', 10) || 20, 100);
        const page = Math.max(parseInt(req.query.page || '1', 10) || 1, 1);
        const skip = (page - 1) * limit;
        const [posts, total] = await Promise.all([
            Post.find().sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'username'),
            Post.countDocuments()
        ]);
        // fetch replies for these posts
        const postIds = posts.map(p => p._id);
        const replies = (Reply && Reply.find) ? await Reply.find({ post: { $in: postIds } }).sort({ createdAt: 1 }).populate('user', 'username') : [];
        const repliesByPost = (replies || []).reduce((acc, r) => { acc[r.post] = acc[r.post] || []; acc[r.post].push({ id: r._id, content: r.content, createdAt: r.createdAt, user: { id: r.user._id, username: r.user.username } }); return acc; }, {});
            res.json({ posts: posts.map(p => ({ id: p._id, content: p.content, createdAt: p.createdAt, user: { id: p.user._id, username: p.user.username }, likesCount: p.likes ? p.likes.length : 0, likedBy: p.likes || [], replies: repliesByPost[p._id] || [] })), page, limit, total });
    } catch (err) {
        logger.error('feed_error', { error: err.message, stack: err.stack });
        // Render friendly error page for HTML requests, JSON error otherwise
        if (req.accepts && req.accepts('html')) return res.status(500).render('error', { message: 'Unable to load feed', backUrl: '/' });
        return res.status(500).json({ error: 'internal server error' });
    }
});

// Get a single post with replies
app.get('/api/posts/:id', async (req, res) => {
    try {
        const post = await Post.findById(req.params.id).populate('user', 'username');
        if (!post) return res.status(404).json({ error: 'not found' });
        const replies = (Reply && Reply.find) ? await Reply.find({ post: post._id }).sort({ createdAt: 1 }).populate('user', 'username') : [];
        res.json({ id: post._id, content: post.content, createdAt: post.createdAt, user: { id: post.user._id, username: post.user.username }, likesCount: post.likes ? post.likes.length : 0, likedBy: post.likes || [], replies: (replies || []).map(r => ({ id: r._id, content: r.content, createdAt: r.createdAt, user: { id: r.user._id, username: r.user.username } })) });
    } catch (err) {
        logger.error('post_fetch_error', { error: err.message, stack: err.stack });
        res.status(500).json({ error: 'internal server error' });
    }
});

// Toggle like on a post
app.post('/posts/:id/like', async (req, res) => {
    try {
        if (!req.session || !req.session.userId) return res.status(401).json({ error: 'authentication required' });
        const userId = req.session.userId;
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json({ error: 'post not found' });
        const existing = post.likes && post.likes.find(u => u.toString() === userId.toString());
        if (existing) {
            // unlike
            post.likes = post.likes.filter(u => u.toString() !== userId.toString());
            await post.save();
            logger.info('post_unliked', { postId: post._id.toString(), userId: userId.toString() });
            return res.json({ liked: false, likesCount: post.likes.length });
        } else {
            post.likes = post.likes || [];
            post.likes.push(userId);
            await post.save();
            logger.info('post_liked', { postId: post._id.toString(), userId: userId.toString() });
            return res.json({ liked: true, likesCount: post.likes.length });
        }
    } catch (err) {
        logger.error('like_error', { error: err.message, stack: err.stack });
        res.status(500).json({ error: 'internal server error' });
    }
});

// Reply to a post (one level)
app.post('/posts/:id/reply', async (req, res) => {
    try {
        if (!req.session || !req.session.userId) return res.status(401).json({ error: 'authentication required' });
        const { content } = req.body;
        if (!content) return res.status(400).json({ error: 'content required' });
        if (content.length > 280) return res.status(400).json({ error: 'content too long' });
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json({ error: 'post not found' });
        const reply = new Reply({ post: post._id, user: req.session.userId, content });
        await reply.save();
        logger.info('reply_created', { postId: post._id.toString(), replyId: reply._id.toString(), userId: req.session.userId.toString() });
        if (req.is('application/x-www-form-urlencoded')) return res.redirect('/feed');
        res.status(201).json({ message: 'reply created', replyId: reply._id });
    } catch (err) {
        logger.error('reply_error', { error: err.message, stack: err.stack });
        res.status(500).json({ error: 'internal server error' });
    }
});

// Feed page (server-rendered)
app.get('/feed', async (req, res) => {
    try {
        const limit = Math.min(parseInt(req.query.limit || '20', 10) || 20, 100);
        const page = Math.max(parseInt(req.query.page || '1', 10) || 1, 1);
        const skip = (page - 1) * limit;
        const posts = await Post.find().sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'username');
        // attach replies
        const postIds = posts.map(p => p._id);
        const replies = (Reply && Reply.find) ? await Reply.find({ post: { $in: postIds } }).sort({ createdAt: 1 }).populate('user', 'username') : [];
        const repliesByPost = (replies || []).reduce((acc, r) => { acc[r.post] = acc[r.post] || []; acc[r.post].push(r); return acc; }, {});
        // for template, attach replies to post as property
        posts.forEach(p => { p._doc.replies = (repliesByPost[p._id] || []); p._doc.likesCount = p.likes ? p.likes.length : 0; });
        res.render('feed', { posts, page, limit });
    } catch (err) {
        logger.error('feed_page_error', { error: err.message, stack: err.stack });
        return res.status(500).render('error', { message: 'Unable to render feed', backUrl: '/' });
    }
});

// Per-user feed API
app.get('/api/users/:username/posts', async (req, res) => {
    try {
        const { username } = req.params;
        const user = await User.findOne({ username });
        if (!user) return res.status(404).json({ error: 'user not found' });
        const limit = Math.min(parseInt(req.query.limit || '20', 10) || 20, 100);
        const page = Math.max(parseInt(req.query.page || '1', 10) || 1, 1);
        const skip = (page - 1) * limit;
        const [posts, total] = await Promise.all([
            Post.find({ user: user._id }).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'username'),
            Post.countDocuments({ user: user._id })
        ]);
        res.json({ user: { id: user._id, username: user.username }, posts: posts.map(p => ({ id: p._id, content: p.content, createdAt: p.createdAt, user: { id: p.user._id, username: p.user.username } })), page, limit, total });
    } catch (err) {
        logger.error('user_feed_error', { error: err.message, stack: err.stack });
        res.status(500).json({ error: 'internal server error' });
    }
});

// User profile page
app.get('/user/:username', async (req, res) => {
    try {
        const { username } = req.params;
        const user = await User.findOne({ username });
        if (!user) return res.status(404).send('User not found');
        const limit = Math.min(parseInt(req.query.limit || '20', 10) || 20, 100);
        const page = Math.max(parseInt(req.query.page || '1', 10) || 1, 1);
        const skip = (page - 1) * limit;
        const posts = await Post.find({ user: user._id }).sort({ createdAt: -1 }).skip(skip).limit(limit);
        logger.info('profile_view', { userId: user._id.toString(), viewer: req.session ? req.session.userId : null });
        try {
            res.render('profile', { user, posts, page, limit });
        } catch (err2) {
            logger.error('profile_render_error', { error: err2.message, stack: err2.stack });
            console.error(err2 && err2.stack);
            throw err2;
        }
    } catch (err) {
        logger.error('profile_page_error', { error: err.message, stack: err.stack });
        res.status(500).send('Error');
    }
});

// Generic error handler to capture async view/render errors
app.use((err, req, res, next) => {
    logger.error('unhandled_error', { message: err && err.message, stack: err && err.stack });
    // if headers already sent, delegate
    if (res.headersSent) return next(err);
    // Render a friendly error page for HTML acceptors, otherwise JSON
    if (req.accepts && req.accepts('html')) return res.status(500).render('error', { message: err && err.message ? err.message : 'Internal server error', backUrl: req.get('Referer') || '/' });
    return res.status(500).json({ error: 'internal server error' });
});

