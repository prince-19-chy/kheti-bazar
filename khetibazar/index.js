// Vercel entry point (project root).
// Vercel's Express preset finds this file because it requires "express" (the
// detector looks for app.js / index.js / server.js at the root or under src/).
// It runs the whole API as one Vercel Function and serves public/ from its CDN.
// Local development uses server/dev.js; the tests use server/app.js directly.
const express = require('express'); // eslint-disable-line no-unused-vars -- Vercel detection needs this import
const app = require('./server/app');

module.exports = app;
