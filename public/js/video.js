/* ═══════════ WEBRTC VIDEO MODULE ═══════════ */
const Video = (() => {
  let localStream = null;
  let peerConnection = null;
  let cameraOn = true;
  let micOn = true;
  let isFlipped = false;
  let currentCameraId = null;
  let currentMicId = null;

  const config = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { 
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      { 
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      }
    ]
  };

  // ── Enumerate devices and populate dropdowns ──
  async function enumerateDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const camSelect = document.getElementById('select-camera');
      const micSelect = document.getElementById('select-mic');
      if (!camSelect || !micSelect) return;

      // Save current selections
      const prevCam = camSelect.value;
      const prevMic = micSelect.value;

      camSelect.innerHTML = '';
      micSelect.innerHTML = '';

      let camIndex = 0, micIndex = 0;
      devices.forEach(d => {
        if (d.kind === 'videoinput') {
          const opt = document.createElement('option');
          opt.value = d.deviceId;
          opt.textContent = d.label || `Camera ${++camIndex}`;
          if (d.deviceId === currentCameraId) opt.selected = true;
          camSelect.appendChild(opt);
        } else if (d.kind === 'audioinput') {
          const opt = document.createElement('option');
          opt.value = d.deviceId;
          opt.textContent = d.label || `Mic ${++micIndex}`;
          if (d.deviceId === currentMicId) opt.selected = true;
          micSelect.appendChild(opt);
        }
      });

      // Restore if possible
      if (prevCam && camSelect.querySelector(`option[value="${prevCam}"]`)) camSelect.value = prevCam;
      if (prevMic && micSelect.querySelector(`option[value="${prevMic}"]`)) micSelect.value = prevMic;
    } catch (e) { console.error('[Video] enumerateDevices error:', e); }
  }

  // ── Switch camera or mic ──
  async function switchDevice(cameraId, micId) {
    const constraints = {
      video: cameraId ? { deviceId: { exact: cameraId } } : true,
      audio: micId ? { deviceId: { exact: micId } } : true
    };

    try {
      // Stop old tracks
      if (localStream) localStream.getTracks().forEach(t => t.stop());

      localStream = await navigator.mediaDevices.getUserMedia(constraints);
      const localVideo = document.getElementById('local-video');
      if (localVideo) localVideo.srcObject = localStream;
      feedRawVideo(localStream);

      // Store current IDs
      const vTrack = localStream.getVideoTracks()[0];
      const aTrack = localStream.getAudioTracks()[0];
      if (vTrack) currentCameraId = vTrack.getSettings().deviceId;
      if (aTrack) currentMicId = aTrack.getSettings().deviceId;

      // If in a peer connection, replace tracks
      if (peerConnection) {
        const senders = peerConnection.getSenders();
        for (const sender of senders) {
          if (sender.track?.kind === 'video' && vTrack) {
            await sender.replaceTrack(vTrack);
          } else if (sender.track?.kind === 'audio' && aTrack) {
            await sender.replaceTrack(aTrack);
          }
        }
      }

      // Re-apply mute states
      if (vTrack) vTrack.enabled = cameraOn;
      if (aTrack) aTrack.enabled = micOn;

      // Re-enumerate to update labels (after permission granted)
      await enumerateDevices();
    } catch (e) {
      console.error('[Video] switchDevice error:', e);
    }
  }

  let currentFacingMode = 'user';

  async function flipCamera() {
    currentFacingMode = currentFacingMode === 'user' ? 'environment' : 'user';
    
    const constraints = {
      video: { facingMode: currentFacingMode },
      audio: currentMicId ? { deviceId: { exact: currentMicId } } : true
    };

    try {
      if (localStream) localStream.getTracks().forEach(t => t.stop());

      localStream = await navigator.mediaDevices.getUserMedia(constraints);
      const localVideo = document.getElementById('local-video');
      if (localVideo) {
        localVideo.srcObject = localStream;
        localVideo.style.transform = currentFacingMode === 'user' ? 'scaleX(-1)' : 'scaleX(1)';
      }
      feedRawVideo(localStream);

      const vTrack = localStream.getVideoTracks()[0];
      const aTrack = localStream.getAudioTracks()[0];
      if (vTrack) currentCameraId = vTrack.getSettings().deviceId;
      if (aTrack) currentMicId = aTrack.getSettings().deviceId;

      if (peerConnection) {
        const senders = peerConnection.getSenders();
        for (const sender of senders) {
          if (sender.track?.kind === 'video' && vTrack) {
            await sender.replaceTrack(vTrack);
          } else if (sender.track?.kind === 'audio' && aTrack) {
            await sender.replaceTrack(aTrack);
          }
        }
      }

      if (vTrack) vTrack.enabled = cameraOn;
      if (aTrack) aTrack.enabled = micOn;

      await enumerateDevices();
    } catch (e) {
      console.error('[Video] flipCamera error:', e);
      if (currentFacingMode === 'environment') {
        currentFacingMode = 'user';
        flipCamera();
      }
    }
  }

  let faceCheckInterval = null;
  let continuousNoFaceSeconds = 0;
  let modelsLoaded = false;

  async function loadFaceModels() {
    if (modelsLoaded) return;
    try {
      const MODEL_URL = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights';
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
      modelsLoaded = true;
      console.log('[Face API] Models loaded successfully');
    } catch (e) {
      console.error('[Face API] Error loading models:', e);
    }
  }

  function startFaceDetection() {
    const video = document.getElementById('local-video');
    if (!video) return;
    
    if (!modelsLoaded) loadFaceModels();
    
    continuousNoFaceSeconds = 0;
    
    if (faceCheckInterval) {
      clearInterval(faceCheckInterval);
    }
    
    faceCheckInterval = setInterval(async () => {
      if (!cameraOn || !localStream || video.videoWidth === 0) return;
      if (!modelsLoaded || typeof faceapi === 'undefined') return;
      
      try {
        const detections = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.2 }));
        
        if (!detections) {
          continuousNoFaceSeconds++;
          if (continuousNoFaceSeconds >= 10 && !faceWarningActive) {
            triggerFaceWarning();
          }
        } else {
          continuousNoFaceSeconds = 0;
          if (faceWarningActive) {
            resolveFaceWarning();
          }
        }
      } catch (e) {
        console.error('[Face API] Detection error:', e);
      }
    }, 1000);
  }

  function stopFaceDetection() {
    if (faceCheckInterval) {
      clearInterval(faceCheckInterval);
      faceCheckInterval = null;
    }
    continuousNoFaceSeconds = 0;
  }

  function feedRawVideo(stream) {
    const raw = document.getElementById('raw-local-video');
    if (raw) { raw.srcObject = stream; raw.play().catch(() => {}); }
  }

  async function startLocalStream() {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      const localVideo = document.getElementById('local-video');
      if (localVideo) localVideo.srcObject = localStream;
      feedRawVideo(localStream);
      cameraOn = true;
      micOn = true;

      // Store device IDs
      const vTrack = localStream.getVideoTracks()[0];
      const aTrack = localStream.getAudioTracks()[0];
      if (vTrack) currentCameraId = vTrack.getSettings().deviceId;
      if (aTrack) currentMicId = aTrack.getSettings().deviceId;

      updateToggleUI();
      await enumerateDevices();
      startFaceDetection();
      return true;
    } catch (err) {
      console.error('[Video] getUserMedia error:', err);
      return false;
    }
  }

  function stopLocalStream() {
    stopFaceDetection();
    if (localStream) {
      localStream.getTracks().forEach(t => t.stop());
      localStream = null;
    }
    const localVideo = document.getElementById('local-video');
    if (localVideo) localVideo.srcObject = null;
  }

  function createPeerConnection() {
    if (peerConnection) { peerConnection.close(); peerConnection = null; }
    peerConnection = new RTCPeerConnection(config);
    setupPC();
    if (localStream) {
      localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
    }
    return peerConnection;
  }

  async function createOffer() {
    createPeerConnection();
    try {
      const offer = await peerConnection.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      await peerConnection.setLocalDescription(offer);
      SocketClient.send('webrtc-offer', { offer: peerConnection.localDescription });
    } catch (err) { console.error('[Video] createOffer error:', err); }
  }

  let iceCandidatesQueue = [];

  async function handleOffer(offer) {
    createPeerConnection();
    try {
      await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
      processIceQueue();
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      SocketClient.send('webrtc-answer', { answer: peerConnection.localDescription });
    } catch (err) { console.error('[Video] handleOffer error:', err); }
  }

  async function handleAnswer(answer) {
    if (peerConnection && peerConnection.signalingState === 'have-local-offer') {
      try {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
        processIceQueue();
      } catch (err) { console.error('[Video] handleAnswer error:', err); }
    }
  }

  async function handleIceCandidate(candidate) {
    if (!peerConnection) return;
    if (!peerConnection.remoteDescription || !peerConnection.remoteDescription.type) {
      iceCandidatesQueue.push(candidate);
    } else {
      try { await peerConnection.addIceCandidate(new RTCIceCandidate(candidate)); }
      catch (e) { console.error('[Video] ICE error:', e); }
    }
  }

  function processIceQueue() {
    iceCandidatesQueue.forEach(candidate => {
      peerConnection.addIceCandidate(new RTCIceCandidate(candidate)).catch(e => console.error(e));
    });
    iceCandidatesQueue = [];
  }

  function setupPC() {
    peerConnection.onicecandidate = (e) => {
      if (e.candidate) SocketClient.send('webrtc-ice-candidate', { candidate: e.candidate });
    };
    peerConnection.ontrack = (e) => {
      const remoteVideo = document.getElementById('remote-video');
      const placeholder = document.getElementById('remote-placeholder');
      if (remoteVideo && e.streams[0]) {
        remoteVideo.srcObject = e.streams[0];
        remoteVideo.play().catch(err => console.error('[Video] Autoplay blocked:', err));
        if (placeholder) placeholder.classList.add('hidden');
      }
    };
    peerConnection.oniceconnectionstatechange = () => {
      if (!peerConnection) return;
      if (peerConnection.iceConnectionState === 'connected' || peerConnection.iceConnectionState === 'completed') {
        UI.hideVideoSearching();
      }
    };
    peerConnection.onconnectionstatechange = () => {
      if (!peerConnection) return;
      if (peerConnection.connectionState === 'disconnected' || peerConnection.connectionState === 'failed') {
        cleanupPeer();
      }
    };
  }

  function cleanupPeer() {
    if (peerConnection) { peerConnection.close(); peerConnection = null; }
    iceCandidatesQueue = [];
    const remoteVideo = document.getElementById('remote-video');
    const placeholder = document.getElementById('remote-placeholder');
    if (remoteVideo) remoteVideo.srcObject = null;
    if (placeholder) placeholder.classList.remove('hidden');
  }

  function toggleCamera() {
    if (!localStream) return;
    const track = localStream.getVideoTracks()[0];
    if (track) { cameraOn = !cameraOn; track.enabled = cameraOn; updateToggleUI(); }
  }

  function toggleMic() {
    if (!localStream) return;
    const track = localStream.getAudioTracks()[0];
    if (track) { micOn = !micOn; track.enabled = micOn; updateToggleUI(); }
  }

  function updateToggleUI() {
    const camOn = document.getElementById('icon-camera-on');
    const camOff = document.getElementById('icon-camera-off');
    const micOnIcon = document.getElementById('icon-mic-on');
    const micOffIcon = document.getElementById('icon-mic-off');
    const camBtn = document.getElementById('btn-toggle-camera');
    const micBtn = document.getElementById('btn-toggle-mic');
    if (camBtn) camBtn.classList.toggle('off', !cameraOn);
    if (camOn) camOn.classList.toggle('hidden', !cameraOn);
    if (camOff) camOff.classList.toggle('hidden', cameraOn);
    if (micBtn) micBtn.classList.toggle('off', !micOn);
    if (micOnIcon) micOnIcon.classList.toggle('hidden', !micOn);
    if (micOffIcon) micOffIcon.classList.toggle('hidden', micOn);
  }

  // ── Capture snapshot from remote video ──
  function captureRemoteSnapshot() {
    const video = document.getElementById('remote-video');
    if (!video || !video.srcObject || video.videoWidth === 0) return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.7);
    } catch (e) {
      console.error('[Video] Snapshot error:', e);
      return null;
    }
  }
  // ── AI Face Detection Warning Flow ──
  let faceOffenseCount = 0;
  let faceWarningActive = false;
  let faceCountdownTimer = null;

  function triggerFaceWarning() {
    if (faceWarningActive) return;

    const modal = document.getElementById('face-warning-modal');
    const textEl = document.getElementById('face-warning-text');
    const numberEl = document.getElementById('face-countdown-number');
    const countdownBox = document.querySelector('.face-countdown-box');
    
    faceWarningActive = true;
    faceOffenseCount++;
    countdownBox.style.display = 'flex';
    modal.classList.add('show');

    // Calculate progressive seconds: 5, 10, 20, 40, etc.
    let seconds = 5 * Math.pow(2, faceOffenseCount - 1);
    
    const inCall = (peerConnection !== null);
    
    if (!inCall) {
      textEl.textContent = "Your face is not clearly visible. Please position your face properly in front of the camera.";
    } else {
      if (faceOffenseCount === 1) {
        textEl.textContent = "Your face is not clearly visible. Please position your face properly in front of the camera.";
      } else if (faceOffenseCount === 2) {
        textEl.textContent = "Face still not detected. Please keep your face visible on camera. Access will be paused if no face is detected.";
      } else {
        textEl.textContent = "Multiple face-detection warnings received. Video access is restricted until a face is detected.";
      }
    }

    numberEl.textContent = seconds;
    
    // Start countdown
    faceCountdownTimer = setInterval(() => {
      seconds--;
      numberEl.textContent = seconds;
      if (seconds <= 0) {
        // Countdown finished, hide modal (assume face returned)
        resolveFaceWarning();
      }
    }, 1000);
  }

  function resolveFaceWarning() {
    faceWarningActive = false;
    clearInterval(faceCountdownTimer);
    const modal = document.getElementById('face-warning-modal');
    if (modal) modal.classList.remove('show');
    const remoteVideo = document.getElementById('remote-video');
    if (remoteVideo && remoteVideo.paused) {
      remoteVideo.play().catch(e => console.error('[Video] Play error:', e));
    }
  }

  function cleanup() {
    cleanupPeer();
    stopLocalStream();
    faceOffenseCount = 0; // reset on cleanup
    faceWarningActive = false;
    clearInterval(faceCountdownTimer);
    Filters.cleanup();
  }

  // ── Apply filter to WebRTC stream ──
  async function applyFilterToStream() {
    const fc = document.getElementById('filter-canvas');
    if (!fc) return;
    const canvasStream = fc.captureStream(30);
    const filteredVideoTrack = canvasStream.getVideoTracks()[0];
    if (!filteredVideoTrack) return;

    // Replace WebRTC track if in a call
    if (peerConnection) {
      const senders = peerConnection.getSenders();
      for (const sender of senders) {
        if (sender.track?.kind === 'video') {
          try { await sender.replaceTrack(filteredVideoTrack); } catch(e) { console.error('[Video] Filter track replace error:', e); }
        }
      }
    }
    // Show filtered view locally (raw-local-video keeps feeding the canvas)
    const localVideo = document.getElementById('local-video');
    if (localVideo) localVideo.srcObject = canvasStream;
  }

  // Restore original stream to WebRTC and display
  async function removeFilterFromStream() {
    if (!localStream) return;
    const vTrack = localStream.getVideoTracks()[0];
    // Replace WebRTC track
    if (peerConnection && vTrack) {
      const senders = peerConnection.getSenders();
      for (const sender of senders) {
        if (sender.track?.kind === 'video') {
          try { await sender.replaceTrack(vTrack); } catch(e) { console.error('[Video] Restore track error:', e); }
        }
      }
    }
    // Restore local display
    const localVideo = document.getElementById('local-video');
    if (localVideo) localVideo.srcObject = localStream;
  }

  function getLocalStream() { return localStream; }

  // Hook test button
  document.addEventListener('DOMContentLoaded', () => {
    const btnSimulate = document.getElementById('btn-simulate-ai');
    if (btnSimulate) {
      btnSimulate.addEventListener('click', triggerFaceWarning);
    }
  });

  return {
    startLocalStream, stopLocalStream, createOffer, handleOffer,
    handleAnswer, handleIceCandidate, toggleCamera, toggleMic,
    cleanupPeer, cleanup, captureRemoteSnapshot,
    switchDevice, flipCamera, enumerateDevices,
    triggerFaceWarning, resolveFaceWarning,
    applyFilterToStream, removeFilterFromStream, getLocalStream
  };
})();

