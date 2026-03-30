const mongoose = require('mongoose');

// User Schema
const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);

// Post Schema
const postSchema = new mongoose.Schema({
    content: { type: String, required: true, maxlength: 280 }, // Limit to 280 characters
    createdAt: { type: Date, default: Date.now, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
});

// Index to support chronological queries
postSchema.index({ createdAt: -1 });

// Virtual for like count
postSchema.virtual('likesCount').get(function() {
    return (this.likes && this.likes.length) || 0;
});

const Post = mongoose.model('Post', postSchema);

// Reply Schema - one level replies attached to post
const replySchema = new mongoose.Schema({
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, required: true, maxlength: 280 },
    createdAt: { type: Date, default: Date.now }
});

const Reply = mongoose.model('Reply', replySchema);

// Log schema for structured login and other events
const logSchema = new mongoose.Schema({
    log_category: { type: String, required: true, index: true },
    severity: { type: String, enum: ['info', 'warning', 'error'], required: true, index: true },
    info: { type: mongoose.Schema.Types.Mixed, required: true },
    createdAt: { type: Date, default: Date.now, index: true }
});

const Log = mongoose.model('Log', logSchema);

module.exports = { User, Post, Reply, Log }; 