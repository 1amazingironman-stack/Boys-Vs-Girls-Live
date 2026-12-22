const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { WebcastPushConnection } = require('tiktok-live-connector');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

let tiktok = null;
let currentUser = null;

function detectSide(text) {
  const t = (text || '').toLowerCase();
  if (/\b(boy|boys|b)\b/.test(t)) return 'boys';
  if (/\b(girl|girls|g)\b/.test(t)) return 'girls';
  return null;
}

function connectToLive(username, socket) {
  if (tiktok) {
    try { tiktok.disconnect(); } catch (e) {}
    tiktok = null;
  }
  currentUser = username;
  tiktok = new WebcastPushConnection(username);

  tiktok.connect().then(() => {
    io.emit('status', { ok: true, message: 'Connected to @' + username });
  }).catch((err) => {
    io.emit('status', { ok: false, message: 'Could not connect: ' + (err && err.message ? err.message : err) });
  });

  tiktok.on('chat', (data) => {
    const side = detectSide(data.comment);
    if (side) {
      io.emit('vote', { side, weight: 1, user: data.uniqueId });
    }
  });

  tiktok.on('like', (data) => {
    // Likes give a small pull to a random side so they stay fair.
    io.emit('like', { count: data.likeCount || 1, user: data.uniqueId });
  });

  tiktok.on('gift', (data) => {
    // Only count when the streak ends, so one gift is not counted many times.
    if (data.giftType === 1 && data.repeatEnd === false) return;
    const coins = (data.diamondCount || 1) * (data.repeatCount || 1);
    io.emit('gift', { coins, user: data.uniqueId, giftName: data.giftName });
  });

  tiktok.on('disconnected', () => {
    io.emit('status', { ok: false, message: 'Disconnected from the live' });
  });

  tiktok.on('streamEnd', () => {
    io.emit('status', { ok: false, message: 'The live has ended' });
  });
}

io.on('connection', (socket) => {
  socket.emit('status', {
    ok: !!tiktok,
    message: currentUser ? 'Connected to @' + currentUser : 'Not connected yet'
  });

  socket.on('connectLive', (username) => {
    const clean = String(username || '').replace('@', '').trim();
    if (!clean) return;
    connectToLive(clean, socket);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Running on port ' + PORT));
