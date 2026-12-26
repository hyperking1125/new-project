/* ═══════════ TEXT CHAT MODULE ═══════════ */
const Chat = (() => {
  let typingTimer = null;
  let isTyping = false;

  function addMessage(containerId, text, type) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const msg = document.createElement('div');
    msg.className = `message ${type}`;
    if (type === 'system') {
      if (text.includes('now chatting')) msg.classList.add('connected-msg');
      if (text.includes('disconnected') || text.includes('left')) msg.classList.add('disconnected-msg');
      msg.innerHTML = text;
    } else if (type === 'you') {
      msg.innerHTML = `<span class="msg-sender msg-sender-you">You:</span> ${escapeHtml(text)}`;
    } else if (type === 'stranger') {
      msg.innerHTML = `<span class="msg-sender msg-sender-stranger">Stranger:</span> ${escapeHtml(text)}`;
    } else {
      msg.textContent = text;
    }
    container.appendChild(msg);
    container.scrollTop = container.scrollHeight;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function clearMessages(containerId) {
    const container = document.getElementById(containerId);
    if (container) container.innerHTML = '';
  }

  function handleInput(inputId, callback) {
    const input = document.getElementById(inputId);
    if (!input) return;

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const text = input.value.trim();
        if (text) {
          callback(text);
          input.value = '';
          handleStopTyping();
        }
      }
    });

    input.addEventListener('input', () => {
      if (!isTyping) {
        isTyping = true;
        SocketClient.send('typing');
      }
      clearTimeout(typingTimer);
      typingTimer = setTimeout(handleStopTyping, 1500);
    });
  }

  function handleStopTyping() {
    if (isTyping) {
      isTyping = false;
      SocketClient.send('stop-typing');
    }
    clearTimeout(typingTimer);
  }

  function bindSendButton(btnId, inputId, callback) {
    const btn = document.getElementById(btnId);
    const input = document.getElementById(inputId);
    if (!btn || !input) return;

    btn.addEventListener('click', () => {
      const text = input.value.trim();
      if (text) {
        callback(text);
        input.value = '';
        handleStopTyping();
      }
    });
  }

  return { addMessage, clearMessages, handleInput, bindSendButton, handleStopTyping };
})();
