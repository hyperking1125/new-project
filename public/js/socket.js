/* ═══════════ SOCKET.IO CLIENT ═══════════ */
const SocketClient = (() => {
  let socket = null;
  const listeners = {};

  function connect() {
    socket = io({ transports: ['websocket', 'polling'] });

    socket.on('connect', () => {
      console.log('[Socket] Connected:', socket.id);
      emit('_connected');
    });

    socket.on('disconnect', () => {
      console.log('[Socket] Disconnected');
      emit('_disconnected');
    });

    // Forward all server events
    const events = [
      'session', 'online-count', 'waiting', 'matched',
      'receive-message', 'stranger-typing', 'stranger-stop-typing',
      'stranger-disconnected', 'report-acknowledged',
      'webrtc-offer', 'webrtc-answer', 'webrtc-ice-candidate'
    ];
    events.forEach(evt => {
      socket.on(evt, (data) => emit(evt, data));
    });

    return socket;
  }

  function emit(event, data) {
    if (listeners[event]) {
      listeners[event].forEach(fn => fn(data));
    }
  }

  function on(event, fn) {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(fn);
  }

  function send(event, data) {
    if (socket && socket.connected) {
      socket.emit(event, data);
    }
  }

  function isConnected() {
    return socket && socket.connected;
  }

  return { connect, on, send, isConnected };
})();
