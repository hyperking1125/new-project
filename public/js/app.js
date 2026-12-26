/* ══════════════ uMingle Replica App ══════════════ */
(() => {
  'use strict';

  let currentMode = 'text';
  let interests = [];
  let isConnected = false;
  let videoStarted = false;
  let myCountry = null;
  let strangerCountry = null;
  let lastStrangerId = null;

  // ── FAQ Accordion ──
  document.querySelectorAll('.faq-question').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = btn.parentElement;
      const wasActive = item.classList.contains('active');
      document.querySelectorAll('.faq-item').forEach(i => i.classList.remove('active'));
      if (!wasActive) item.classList.add('active');
    });
  });

  // ── Theme Management ──
  const toggleBtn = document.getElementById('theme-toggle');
  const toggleBtnVideo = document.getElementById('theme-toggle-video');
  const toggleBtnText = document.getElementById('theme-toggle-text');
  const htmlEl = document.documentElement;

  // Sync with child views if any
  function applyTheme(theme) {
    htmlEl.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }

  toggleBtn?.addEventListener('click', () => {
    const current = htmlEl.getAttribute('data-theme');
    const target = current === 'dark' ? 'light' : 'dark';
    applyTheme(target);
  });

  toggleBtnVideo?.addEventListener('click', () => {
    const current = htmlEl.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  toggleBtnText?.addEventListener('click', () => {
    const current = htmlEl.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  // Load saved theme
  const savedTheme = localStorage.getItem('theme') || 'dark';
  applyTheme(savedTheme);

  // ── Country Detection ──
  (async () => {
    try {
      const res = await fetch('https://ipapi.co/json/');
      const data = await res.json();
      myCountry = data.country_name || null;
      const cc = data.country_code ? data.country_code.toLowerCase() : '';
      if (myCountry && cc) {
        myCountry = `<img src="https://flagcdn.com/20x15/${cc}.png" style="vertical-align:middle;margin-right:4px;" alt="${cc}"> ${myCountry}`;
      }
      SocketClient.on('_connected', () => {
        SocketClient.send('set-country', { country: myCountry });
      });
      if (SocketClient.isConnected()) {
        SocketClient.send('set-country', { country: myCountry });
      }
    } catch (e) { console.log('[App] Country detection failed:', e); }
  })();

  // ── Interests ──
  const interestInput = document.getElementById('interests-input');
  const interestTags = document.getElementById('interest-tags');

  interestInput?.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ',') && interestInput.value.trim()) {
      e.preventDefault();
      const tag = interestInput.value.trim().replace(/,/g, '');
      if (tag && !interests.includes(tag.toLowerCase()) && interests.length < 10) {
        interests.push(tag.toLowerCase());
        renderTags();
      }
      interestInput.value = '';
    }
  });

  function renderTags() {
    if (!interestTags) return;
    interestTags.innerHTML = interests.map((t, i) =>
      `<span class="interest-tag">${t}<span class="interest-tag-remove" data-idx="${i}">✕</span></span>`
    ).join('');
    interestTags.querySelectorAll('.interest-tag-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        interests.splice(parseInt(btn.dataset.idx), 1);
        renderTags();
      });
    });
  }

  // ── Invite URL Logic ──
  const urlParams = new URLSearchParams(window.location.search);
  const inviteRoom = urlParams.get('room') || urlParams.get('interest');
  if (inviteRoom && !interests.includes(inviteRoom.toLowerCase())) {
    interests.push(inviteRoom.toLowerCase());
    renderTags();
  }

  const btnInvite = document.getElementById('btn-invite-friend');
  if (btnInvite) {
    btnInvite.addEventListener('click', () => {
      let roomId = interests.find(i => i.startsWith('room-'));
      if (!roomId) {
        roomId = 'room-' + Math.random().toString(36).substring(2, 10);
        if (interests.length < 10) {
          interests.push(roomId);
          renderTags();
        }
      }
      const inviteUrl = window.location.origin + window.location.pathname + '?room=' + roomId;
      navigator.clipboard.writeText(inviteUrl).then(() => {
        const originalText = btnInvite.innerHTML;
        btnInvite.innerHTML = '<span>✅</span> Link Copied! Send it to your friend.';
        setTimeout(() => btnInvite.innerHTML = originalText, 3000);
      }).catch(err => {
        alert('Failed to copy link: ' + inviteUrl);
      });
    });
  }

  // ── Connect Socket ──
  SocketClient.connect();

  // ── Online Count ──
  SocketClient.on('online-count', (count) => {
    document.querySelectorAll('.online-count').forEach(el => {
      el.textContent = count + (count.toString().endsWith('+') ? '' : '+');
    });
  });

  // ── Banned Modal ──
  SocketClient.on('banned', (info) => {
    const reason = document.getElementById('ban-reason');
    const duration = document.getElementById('ban-duration');
    if (reason) reason.textContent = 'Reason: ' + (info.reason || 'Inappropriate behavior');
    if (duration) duration.textContent = `Time remaining: ${info.minutes} minute(s)`;
    document.getElementById('ban-modal')?.classList.add('show');
  });

  // ── Start Chat ──
  document.getElementById('btn-text-chat')?.addEventListener('click', () => startChat('text'));
  document.getElementById('btn-video-chat')?.addEventListener('click', () => startChat('video'));

  async function startChat(mode) {
    currentMode = mode;
    if (mode === 'video') {
      const ok = await Video.startLocalStream();
      if (!ok) { alert('Camera access required.'); return; }
      videoStarted = true;
      UI.showView('view-video-chat');
      document.getElementById('chat-warning')?.classList.remove('hidden');
      document.getElementById('chat-info-area').innerHTML = '';
    } else {
      UI.showView('view-text-chat');
      document.getElementById('text-chat-warning')?.classList.remove('hidden');
      // Reset text chat buttons
      const startBtn = document.getElementById('btn-start-text');
      const stopBtn = document.getElementById('btn-stop-text');
      if (startBtn) { startBtn.innerHTML = 'Start<span class="btn-start-sub">ESC</span>'; startBtn.classList.remove('hidden'); }
      if (stopBtn) stopBtn.classList.add('hidden');
      Chat.clearMessages('messages-container');
    }
  }

  // ── Video Interface Buttons ──
  document.getElementById('btn-start-video')?.addEventListener('click', () => {
    if (isConnected) {
      nextStrangerVideo();
    } else {
      document.getElementById('chat-warning')?.classList.add('hidden');
      UI.showVideoSearching();
      Chat.addMessage('video-messages', 'Searching for someone to chat with...', 'system');
      SocketClient.send('join-queue', { mode: 'video', interests });
    }
  });

  function nextStrangerVideo() {
    isConnected = false;
    Video.cleanupPeer();
    UI.showVideoSearching();
    document.getElementById('chat-info-area').innerHTML = '';
    Chat.clearMessages('video-messages');
    Chat.addMessage('video-messages', 'Searching for someone to chat with...', 'system');
    SocketClient.send('next-stranger', { mode: 'video', interests });
  }

  // ── Text Chat Start/Stop ──
  document.getElementById('btn-start-text')?.addEventListener('click', () => {
    if (isConnected) {
      // Skip to next stranger
      isConnected = false;
      Chat.addMessage('messages-container', 'Disconnected. Searching for a new stranger...', 'system');
      SocketClient.send('next-stranger', { mode: 'text', interests });
      const startBtn = document.getElementById('btn-start-text');
      if (startBtn) startBtn.innerHTML = 'Start<span class="btn-start-sub">ESC</span>';
    } else {
      document.getElementById('text-chat-warning')?.classList.add('hidden');
      Chat.addMessage('messages-container', 'Searching for someone to chat with...', 'system');
      SocketClient.send('join-queue', { mode: 'text', interests });
    }
  });

  document.getElementById('btn-stop-text')?.addEventListener('click', () => {
    isConnected = false;
    SocketClient.send('leave-chat');
    const startBtn = document.getElementById('btn-start-text');
    const stopBtn = document.getElementById('btn-stop-text');
    if (startBtn) startBtn.innerHTML = 'Start<span class="btn-start-sub">ESC</span>';
    if (stopBtn) stopBtn.classList.add('hidden');
    Chat.addMessage('messages-container', 'You have disconnected.', 'system');
  });

  document.getElementById('btn-stop-video')?.addEventListener('click', stopChat);
  document.getElementById('btn-cancel-search')?.addEventListener('click', stopChat);

  function stopChat() {
    isConnected = false;
    videoStarted = false;
    SocketClient.send('leave-chat');
    
    if (currentMode === 'video') {
      Video.cleanupPeer();
      const startBtn = document.getElementById('btn-start-video');
      const stopBtn = document.getElementById('btn-stop-video');
      if (startBtn) startBtn.innerHTML = 'Start <span class="btn-start-sub">ESC</span>';
      if (stopBtn) stopBtn.classList.add('hidden');
      
      const infoArea = document.getElementById('chat-info-area');
      if (infoArea) infoArea.innerHTML += `<div class="chat-info-line" style="color:#ff5a5a; font-weight:700; margin-top:5px;">Stranger disconnected.</div>`;
    } else {
      Video.cleanup();
      UI.showView('view-lobby');
      document.getElementById('chat-warning')?.classList.remove('hidden');
    }
  }

  // ── Matched ──
  SocketClient.on('matched', (data) => {
    isConnected = true;
    strangerCountry = data.strangerCountry || null;

    const startBtn = document.getElementById('btn-start-video');
    const stopBtn = document.getElementById('btn-stop-video');
    if (startBtn) startBtn.innerHTML = 'Skip <span class="btn-start-sub">ESC</span>';
    if (stopBtn) stopBtn.classList.remove('hidden');

    const infoArea = document.getElementById('chat-info-area');
    if (infoArea) {
      infoArea.innerHTML = `<div class="chat-info-line" style="color:var(--primary); font-weight:800; font-size:1rem;">🔗 You're now chatting with someone new</div>`;
      if (data.sharedInterests && data.sharedInterests.length > 0) {
        infoArea.innerHTML += `<div class="chat-info-line">You both like <strong>${data.sharedInterests.join(', ')}</strong></div>`;
      }
      if (strangerCountry) {
        infoArea.innerHTML += `<div class="chat-info-line">${strangerCountry}</div>`;
      }
    }

    if (currentMode === 'text') {
      Chat.clearMessages('messages-container');
      const startBtn = document.getElementById('btn-start-text');
      const stopBtn = document.getElementById('btn-stop-text');
      if (startBtn) { startBtn.innerHTML = 'Skip<span class="btn-start-sub">ESC</span>'; }
      if (stopBtn) stopBtn.classList.remove('hidden');
      Chat.addMessage('messages-container', '🔗 You\'re now chatting with someone new', 'system');
      if (data.sharedInterests && data.sharedInterests.length > 0) {
        Chat.addMessage('messages-container', 'You both like: ' + data.sharedInterests.join(', '), 'system');
      }
      if (strangerCountry) {
        Chat.addMessage('messages-container', strangerCountry, 'system');
      }
    } else {
      Chat.clearMessages('video-messages');
      if (data.initiator) {
        setTimeout(() => Video.createOffer(), 300);
      }
    }
  });

  SocketClient.on('stranger-disconnected', () => {
    isConnected = false;

    if (currentMode === 'video') {
      const infoArea = document.getElementById('chat-info-area');
      if (infoArea) infoArea.innerHTML += `<div class="chat-info-line" style="color:#ff5a5a; font-weight:700; margin-top:5px;">Stranger has disconnected. Reconnecting...</div>`;
      Video.cleanupPeer();
      setTimeout(() => {
        if (!videoStarted) return;
        nextStrangerVideo();
      }, 1500);
    } else {
      Chat.addMessage('messages-container', 'Stranger has disconnected.', 'system');
      const startBtn = document.getElementById('btn-start-text');
      const stopBtn = document.getElementById('btn-stop-text');
      if (startBtn) startBtn.innerHTML = 'Start<span class="btn-start-sub">ESC</span>';
      if (stopBtn) stopBtn.classList.add('hidden');
    }
  });

  // ── WebRTC Signaling ──
  SocketClient.on('webrtc-offer', ({ offer }) => Video.handleOffer(offer));
  SocketClient.on('webrtc-answer', ({ answer }) => Video.handleAnswer(answer));
  SocketClient.on('webrtc-ice-candidate', ({ candidate }) => Video.handleIceCandidate(candidate));

  // ── Chat Events ──
  SocketClient.on('receive-message', ({ message }) => {
    const container = currentMode === 'text' ? 'messages-container' : 'video-messages';
    Chat.addMessage(container, message, 'stranger');
  });

  SocketClient.on('stranger-typing', () => {
    const indId = currentMode === 'text' ? 'typing-indicator' : 'video-typing-indicator';
    document.getElementById(indId)?.classList.add('visible');
  });

  SocketClient.on('stranger-stop-typing', () => {
    const indId = currentMode === 'text' ? 'typing-indicator' : 'video-typing-indicator';
    document.getElementById(indId)?.classList.remove('visible');
  });

  // ── Text Mode Navigation ──
  document.getElementById('btn-next-text')?.addEventListener('click', () => {
    isConnected = false;
    UI.showView('view-searching');
    SocketClient.send('next-stranger', { mode: 'text', interests });
  });

  // ── Input Handlers ──
  const sendMsg = (text, container) => {
    SocketClient.send('send-message', { message: text });
    Chat.addMessage(container, text, 'you');
  };

  Chat.handleInput('chat-input', (t) => sendMsg(t, 'messages-container'));
  Chat.bindSendButton('btn-send', 'chat-input', (t) => sendMsg(t, 'messages-container'));
  Chat.handleInput('video-chat-input', (t) => sendMsg(t, 'video-messages'));
  Chat.bindSendButton('btn-video-send', 'video-chat-input', (t) => sendMsg(t, 'video-messages'));

  // ── Video Controls ──
  document.getElementById('btn-toggle-camera')?.addEventListener('click', () => Video.toggleCamera());
  document.getElementById('btn-toggle-mic')?.addEventListener('click', () => Video.toggleMic());

  // ── Stranger Volume Control ──
  const volumeSlider = document.getElementById('stranger-volume');
  const remoteVideo = document.getElementById('remote-video');
  if (volumeSlider && remoteVideo) {
    volumeSlider.addEventListener('input', (e) => {
      remoteVideo.volume = e.target.value;
    });
  }

  // ── Device Selection ──
  document.getElementById('btn-flip-camera')?.addEventListener('click', () => Video.flipCamera());
  document.getElementById('select-camera')?.addEventListener('change', (e) => {
    Video.switchDevice(e.target.value, document.getElementById('select-mic')?.value);
  });
  document.getElementById('select-mic')?.addEventListener('change', (e) => {
    Video.switchDevice(document.getElementById('select-camera')?.value, e.target.value);
  });



  // ── Mobile Media Controls Binding ──
  document.getElementById('btn-mobile-mic')?.addEventListener('click', () => Video.toggleMic());
  document.getElementById('btn-mobile-cam')?.addEventListener('click', () => Video.toggleCamera());
  document.getElementById('btn-mobile-flip')?.addEventListener('click', () => Video.flipCamera());

  // ── Report Logic ──
  document.getElementById('btn-flag-report')?.addEventListener('click', openReport);
  document.getElementById('btn-report-text')?.addEventListener('click', openReport);

  function openReport() {
    const snap = Video.captureRemoteSnapshot();
    const thumb = document.getElementById('report-thumbnail');
    if (snap && thumb) { thumb.src = snap; thumb.style.display = 'block'; }
    document.getElementById('report-modal')?.classList.add('show');
  }

  document.getElementById('btn-cancel-report')?.addEventListener('click', () => {
    document.getElementById('report-modal')?.classList.remove('show');
  });

  document.getElementById('btn-confirm-report')?.addEventListener('click', () => {
    SocketClient.send('report', { reason: 'inappropriate' });
    document.getElementById('report-modal')?.classList.remove('show');
    alert('User reported.');
    if (currentMode === 'video') nextStrangerVideo();
    else document.getElementById('btn-next-text')?.click();
  });

  // ── Key Shortcuts ──
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('report-modal')?.classList.contains('show')) {
        document.getElementById('report-modal')?.classList.remove('show');
      } else if (document.getElementById('filter-drawer')?.classList.contains('open')) {
        document.getElementById('filter-drawer')?.classList.remove('open');
      } else if (isConnected || videoStarted) {
        document.getElementById('btn-start-video')?.click();
      }
    }
    // F key toggles filter drawer
    if (e.key === 'f' && !e.ctrlKey && !e.metaKey && e.target.tagName !== 'INPUT') {
      const drawer = document.getElementById('filter-drawer');
      if (drawer && currentMode === 'video') drawer.classList.toggle('open');
    }
  });

  // ══════════ FILTER UI ══════════
  const filterDrawer = document.getElementById('filter-drawer');
  const filterGrid = document.getElementById('filter-grid');
  let currentFilterCategory = 'effects';

  // Open/Close drawer
  document.getElementById('btn-open-filters')?.addEventListener('click', () => {
    filterDrawer?.classList.toggle('open');
    if (filterDrawer?.classList.contains('open')) populateFilters(currentFilterCategory);
  });
  document.getElementById('btn-close-filters')?.addEventListener('click', () => {
    filterDrawer?.classList.remove('open');
  });
  document.getElementById('btn-mobile-filters')?.addEventListener('click', () => {
    filterDrawer?.classList.toggle('open');
    if (filterDrawer?.classList.contains('open')) populateFilters(currentFilterCategory);
  });

  // Tab switching
  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentFilterCategory = tab.dataset.category;
      populateFilters(currentFilterCategory);
    });
  });

  // Populate filter grid
  function populateFilters(category) {
    if (!filterGrid) return;
    const filters = Filters.getFilters();
    const activeId = Filters.getActiveFilter();

    let html = `<div class="filter-thumb filter-none${!activeId ? ' active' : ''}" data-filter="none">
      <span class="filter-thumb-emoji">🚫</span><span class="filter-thumb-name">None</span>
    </div>`;

    for (const [id, f] of Object.entries(filters)) {
      if (f.category !== category) continue;
      html += `<div class="filter-thumb${activeId === id ? ' active' : ''}" data-filter="${id}">
        <span class="filter-thumb-emoji">${f.emoji}</span><span class="filter-thumb-name">${f.name}</span>
      </div>`;
    }
    filterGrid.innerHTML = html;

    // Bind clicks
    filterGrid.querySelectorAll('.filter-thumb').forEach(thumb => {
      thumb.addEventListener('click', () => {
        const fid = thumb.dataset.filter;
        if (fid === 'none') {
          Filters.clear();
          Video.removeFilterFromStream();
        } else {
          Filters.init();
          Filters.apply(fid);
          // Give canvas a couple frames to render, then swap the display
          setTimeout(() => Video.applyFilterToStream(), 200);
        }
        // Update active states
        filterGrid.querySelectorAll('.filter-thumb').forEach(t => t.classList.remove('active'));
        thumb.classList.add('active');
        // Update indicator dot
        const indicator = document.getElementById('filter-active-indicator');
        if (indicator) indicator.classList.toggle('visible', fid !== 'none');
      });
    });
  }

})();

