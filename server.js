const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

// ─── Server Setup ───────────────────────────────────────────────
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 10000,
  pingTimeout: 5000,
});

// ─── Page Routes ────────────────────────────────────────────────
app.get('/blog', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/blog.html')));
app.get('/rules', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/rules.html')));
app.get('/terms', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/terms.html')));
app.get('/privacy', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/privacy.html')));

// ─── SEO Landing Pages ──────────────────────────────────────────
app.get('/omegle-alternative', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/omegle-alternative.html')));
app.get('/random-video-chat', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/random-video-chat.html')));
app.get('/talk-to-strangers', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/talk-to-strangers.html')));
app.get('/free-video-call-online', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/free-video-call-online.html')));
app.get('/blog-best-omegle-alternatives', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/blog-best-omegle-alternatives.html')));
app.get('/blog-free-random-video-chat-apps', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/blog-free-random-video-chat-apps.html')));
app.get('/blog-safe-stranger-video-call', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/blog-safe-stranger-video-call.html')));
app.get('/blog-anonymous-online-chat', (req, res) => res.sendFile(path.join(__dirname, 'public/pages/blog-anonymous-online-chat.html')));

app.use(express.static(path.join(__dirname, 'public')));

// ─── State ──────────────────────────────────────────────────────
const users = new Map();        // socketId → user object
const textQueue = [];
const videoQueue = [];
let onlineCount = 0;

// ─── Ban & Report System ────────────────────────────────────────
const bans = new Map();          // ip → { until: timestamp, reason }
const reportCounts = new Map();  // visitorId → { count, lastReport }

function isUserBanned(ip) {
  const ban = bans.get(ip);
  if (!ban) return false;
  if (Date.now() > ban.until) { bans.delete(ip); return false; }
  return true;
}

function getBanInfo(ip) {
  const ban = bans.get(ip);
  if (!ban || Date.now() > ban.until) return null;
  const mins = Math.ceil((ban.until - Date.now()) / 60000);
  return { minutes: mins, reason: ban.reason };
}

function addReport(targetId, targetIp, reason) {
  const entry = reportCounts.get(targetId) || { count: 0, lastReport: 0 };
  entry.count++;
  entry.lastReport = Date.now();
  reportCounts.set(targetId, entry);

  let banDuration = 0;
  if (entry.count >= 5) banDuration = 24 * 60 * 60 * 1000;      // 24h
  else if (entry.count >= 3) banDuration = 60 * 60 * 1000;       // 1h
  else if (entry.count >= 2) banDuration = 10 * 60 * 1000;       // 10min

  if (banDuration > 0 && targetIp) {
    bans.set(targetIp, { until: Date.now() + banDuration, reason });
    console.log(`[BAN] User ${targetId} banned for ${banDuration/60000} mins. IP: ${targetIp}`);
    return true;
  }
  return false;
}

// ─── Helpers ────────────────────────────────────────────────────
function getQueue(mode) {
  return mode === 'video' ? videoQueue : textQueue;
}

function removeFromQueue(socketId) {
  for (const q of [textQueue, videoQueue]) {
    const idx = q.findIndex(u => u.socketId === socketId);
    if (idx !== -1) q.splice(idx, 1);
  }
}

function calculateInterestScore(a, b) {
  if (!a || !b || a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a.map(i => i.toLowerCase().trim()));
  const setB = new Set(b.map(i => i.toLowerCase().trim()));
  let score = 0;
  for (const interest of setA) { if (setB.has(interest)) score++; }
  return score;
}

function findBestMatch(user, queue) {
  if (queue.length === 0) return null;
  let bestIdx = -1, bestScore = -1;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    if (c.socketId === user.socketId) continue;
    const score = calculateInterestScore(user.interests, c.interests);
    if (score > bestScore) { bestScore = score; bestIdx = i; }
  }
  if (bestIdx === -1) {
    const idx = queue.findIndex(c => c.socketId !== user.socketId);
    if (idx === -1) return null;
    bestIdx = idx;
  }
  return queue.splice(bestIdx, 1)[0];
}

function disconnectPair(socketId) {
  const user = users.get(socketId);
  if (!user || !user.partnerId) return;
  const partner = users.get(user.partnerId);
  if (partner) {
    partner.partnerId = null;
    io.to(partner.socketId || user.partnerId).emit('stranger-disconnected');
  }
  user.partnerId = null;
}

function broadcastOnlineCount() {
  io.emit('online-count', onlineCount);
}

function getClientIp(socket) {
  return socket.handshake.headers['x-forwarded-for']?.split(',')[0]?.trim()
    || socket.handshake.address
    || 'unknown';
}

function emitMatch(socket, matchSocket, user, matchUser, sharedInterests, mode) {
  socket.emit('matched', {
    sharedInterests, mode, initiator: false,
    strangerCountry: matchUser.country || null,
  });
  io.to(matchSocket).emit('matched', {
    sharedInterests, mode, initiator: true,
    strangerCountry: user.country || null,
  });
}

// ─── Socket.IO ──────────────────────────────────────────────────
io.on('connection', (socket) => {
  const sessionId = uuidv4();
  const clientIp = getClientIp(socket);

  // Check ban
  const banInfo = getBanInfo(clientIp);
  if (banInfo) {
    socket.emit('banned', banInfo);
    socket.disconnect(true);
    return;
  }

  onlineCount++;
  broadcastOnlineCount();

  users.set(socket.id, {
    id: sessionId,
    socketId: socket.id,
    ip: clientIp,
    interests: [],
    mode: null,
    partnerId: null,
    country: null,
  });

  socket.emit('session', { id: sessionId });
  socket.emit('online-count', onlineCount);

  // ── Set country ──
  socket.on('set-country', ({ country }) => {
    const user = users.get(socket.id);
    if (user) user.country = country || null;
  });

  // ── Join matchmaking queue ──
  socket.on('join-queue', ({ mode, interests }) => {
    const user = users.get(socket.id);
    if (!user) return;
    disconnectPair(socket.id);
    removeFromQueue(socket.id);
    user.mode = mode || 'text';
    user.interests = interests || [];

    const queue = getQueue(user.mode);
    const match = findBestMatch(user, queue);

    if (match) {
      user.partnerId = match.socketId;
      const matchUser = users.get(match.socketId);
      if (matchUser) matchUser.partnerId = socket.id;

      const sharedInterests = (user.interests || []).filter(i =>
        (match.interests || []).map(x => x.toLowerCase().trim()).includes(i.toLowerCase().trim())
      );

      emitMatch(socket, match.socketId, user, matchUser, sharedInterests, user.mode);
    } else {
      queue.push({ socketId: socket.id, interests: user.interests, mode: user.mode, joinedAt: Date.now() });
      socket.emit('waiting');
    }
  });

  // ── Text messaging ──
  socket.on('send-message', ({ message }) => {
    const user = users.get(socket.id);
    if (!user || !user.partnerId) return;
    const clean = String(message).slice(0, 2000).replace(/</g, '&lt;').replace(/>/g, '&gt;');
    io.to(user.partnerId).emit('receive-message', { message: clean });
  });

  // ── Typing indicators ──
  socket.on('typing', () => {
    const user = users.get(socket.id);
    if (!user || !user.partnerId) return;
    io.to(user.partnerId).emit('stranger-typing');
  });
  socket.on('stop-typing', () => {
    const user = users.get(socket.id);
    if (!user || !user.partnerId) return;
    io.to(user.partnerId).emit('stranger-stop-typing');
  });

  // ── WebRTC Signaling ──
  socket.on('webrtc-offer', ({ offer }) => {
    const user = users.get(socket.id);
    if (!user || !user.partnerId) return;
    io.to(user.partnerId).emit('webrtc-offer', { offer });
  });
  socket.on('webrtc-answer', ({ answer }) => {
    const user = users.get(socket.id);
    if (!user || !user.partnerId) return;
    io.to(user.partnerId).emit('webrtc-answer', { answer });
  });
  socket.on('webrtc-ice-candidate', ({ candidate }) => {
    const user = users.get(socket.id);
    if (!user || !user.partnerId) return;
    io.to(user.partnerId).emit('webrtc-ice-candidate', { candidate });
  });

  // ── Next stranger ──
  socket.on('next-stranger', ({ mode, interests }) => {
    disconnectPair(socket.id);
    removeFromQueue(socket.id);
    const user = users.get(socket.id);
    if (!user) return;
    user.mode = mode || 'text';
    user.interests = interests || [];

    const queue = getQueue(user.mode);
    const match = findBestMatch(user, queue);

    if (match) {
      user.partnerId = match.socketId;
      const matchUser = users.get(match.socketId);
      if (matchUser) matchUser.partnerId = socket.id;

      const sharedInterests = (user.interests || []).filter(i =>
        (match.interests || []).map(x => x.toLowerCase().trim()).includes(i.toLowerCase().trim())
      );

      emitMatch(socket, match.socketId, user, matchUser, sharedInterests, user.mode);
    } else {
      queue.push({ socketId: socket.id, interests: user.interests, mode: user.mode, joinedAt: Date.now() });
      socket.emit('waiting');
    }
  });

  // ── Report ──
  socket.on('report', ({ reason, targetId }) => {
    const user = users.get(socket.id);
    if (!user) return;

    // Find the target user by their session id or partner
    let targetUser = null;
    for (const [, u] of users) {
      if (u.id === targetId) { targetUser = u; break; }
    }

    if (targetUser) {
      const banned = addReport(targetUser.id, targetUser.ip, reason);
      console.log(`[REPORT] User ${user.id} reported ${targetUser.id}. Reason: ${reason}. Banned: ${banned}`);
      if (banned) {
        io.to(targetUser.socketId).emit('banned', getBanInfo(targetUser.ip));
        io.to(targetUser.socketId).disconnectSockets(true);
      }
    } else {
      // Target already disconnected — still log
      console.log(`[REPORT] User ${user.id} reported (offline user). Reason: ${reason}`);
    }

    disconnectPair(socket.id);
    socket.emit('report-acknowledged');
  });

  // ── Leave / back to lobby ──
  socket.on('leave-chat', () => {
    disconnectPair(socket.id);
    removeFromQueue(socket.id);
  });

  // ── Disconnect ──
  socket.on('disconnect', () => {
    disconnectPair(socket.id);
    removeFromQueue(socket.id);
    users.delete(socket.id);
    onlineCount = Math.max(0, onlineCount - 1);
    broadcastOnlineCount();
  });
});

// ─── Periodic online count broadcast ────────────────────────────
setInterval(broadcastOnlineCount, 5000);

// ─── Start ──────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n  🚀 Omegle4U running at http://localhost:${PORT}\n`);
});
