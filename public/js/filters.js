/* ═══════════ FACE FILTERS ENGINE ═══════════ */
const Filters = (() => {
  let activeFilter = null;
  let filterCanvas = null;
  let filterCtx = null;
  let animFrame = null;
  let sourceVideo = null;
  let filteredStream = null;
  let lastLandmarks = null;
  let landmarkFrame = 0;
  let hueRotation = 0;

  // ── Filter Definitions ──
  const FILTERS = {
    // Tier 1: CSS Canvas Filters
    'night-vision':   { name: 'Night Vision', emoji: '🌙', category: 'effects', type: 'css', css: 'brightness(1.3) contrast(1.3) saturate(0) sepia(1) hue-rotate(90deg)' },
    'warm-glow':      { name: 'Warm Glow', emoji: '🔥', category: 'effects', type: 'css', css: 'brightness(1.1) contrast(1.1) saturate(1.4) sepia(0.3)' },
    'ice-cold':       { name: 'Ice Cold', emoji: '❄️', category: 'effects', type: 'css', css: 'brightness(1.1) contrast(1.1) saturate(0.8) hue-rotate(180deg)' },
    'cinematic':      { name: 'Cinematic', emoji: '🎬', category: 'effects', type: 'css', css: 'contrast(1.3) brightness(0.95) saturate(1.2) sepia(0.15)' },
    'ghost':          { name: 'Ghost', emoji: '👻', category: 'effects', type: 'css', css: 'brightness(1.4) contrast(0.9) saturate(0) opacity(0.8)' },
    'pop-art':        { name: 'Pop Art', emoji: '🎨', category: 'effects', type: 'css', css: 'contrast(2) brightness(1.2) saturate(2)' },
    'retro-vhs':      { name: 'Retro VHS', emoji: '📺', category: 'effects', type: 'css', css: 'sepia(0.4) contrast(1.3) brightness(0.9) saturate(1.5)' },
    'noir':           { name: 'Noir', emoji: '🖤', category: 'effects', type: 'css', css: 'grayscale(1) contrast(1.4) brightness(0.9)' },
    'dreamy':         { name: 'Dreamy', emoji: '✨', category: 'effects', type: 'css', css: 'brightness(1.15) contrast(0.9) blur(0.5px) saturate(1.3)' },
    'rainbow':        { name: 'Rainbow', emoji: '🌈', category: 'effects', type: 'animated-css' },
    'sunset':         { name: 'Sunset', emoji: '🌅', category: 'effects', type: 'css', css: 'brightness(1.05) contrast(1.1) saturate(1.6) sepia(0.2) hue-rotate(-15deg)' },
    'cyberpunk':      { name: 'Cyberpunk', emoji: '🤖', category: 'effects', type: 'css', css: 'contrast(1.4) brightness(1.1) saturate(1.8) hue-rotate(260deg)' },

    // Tier 2: Face Overlay Filters
    'cool-shades':    { name: 'Cool Shades', emoji: '🕶️', category: 'faces', type: 'overlay', draw: 'drawShades' },
    'clown-nose':     { name: 'Clown Nose', emoji: '🤡', category: 'faces', type: 'overlay', draw: 'drawClownNose' },
    'crown':          { name: 'Crown', emoji: '👑', category: 'faces', type: 'overlay', draw: 'drawCrown' },
    'cat-ears':       { name: 'Cat Ears', emoji: '😺', category: 'faces', type: 'overlay', draw: 'drawCatEars' },
    'dog-face':       { name: 'Dog Face', emoji: '🐶', category: 'faces', type: 'overlay', draw: 'drawDogFace' },
    'devil-horns':    { name: 'Devil Horns', emoji: '😈', category: 'faces', type: 'overlay', draw: 'drawDevilHorns' },
    'halo':           { name: 'Angel Halo', emoji: '😇', category: 'faces', type: 'overlay', draw: 'drawHalo' },
    'mustache':       { name: 'Mustache', emoji: '🥸', category: 'faces', type: 'overlay', draw: 'drawMustache' },

    // Tier 3: Pixel Manipulation
    'mirror-split':   { name: 'Mirror Split', emoji: '🪞', category: 'unique', type: 'pixel', process: 'processMirror' },
    'pixel-glitch':   { name: 'Pixel Glitch', emoji: '🌀', category: 'unique', type: 'pixel', process: 'processGlitch' },
    'vaporwave':      { name: 'Vaporwave', emoji: '💜', category: 'unique', type: 'pixel', process: 'processVaporwave' },
    '8bit':           { name: '8-Bit', emoji: '🎮', category: 'unique', type: 'pixel', process: 'process8Bit' },
    'water-ripple':   { name: 'Water Ripple', emoji: '🌊', category: 'unique', type: 'pixel', process: 'processRipple' },
  };

  // ── Overlay Drawing Functions ──
  const overlays = {
    drawShades(ctx, lm, w, h) {
      const le = lm.getLeftEye(), re = lm.getRightEye();
      const lc = center(le), rc = center(re);
      const eyeDist = dist(lc, rc);
      const angle = Math.atan2(rc.y - lc.y, rc.x - lc.x);
      const glassW = eyeDist * 0.75, glassH = eyeDist * 0.38;
      ctx.save(); ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.fillStyle = 'rgba(20,20,20,0.85)';
      // Left lens
      ctx.beginPath(); roundRect(ctx, lc.x - glassW/2, lc.y - glassH/2, glassW, glassH, 6); ctx.fill(); ctx.stroke();
      // Right lens
      ctx.beginPath(); roundRect(ctx, rc.x - glassW/2, rc.y - glassH/2, glassW, glassH, 6); ctx.fill(); ctx.stroke();
      // Bridge
      ctx.beginPath(); ctx.moveTo(lc.x + glassW/2, lc.y); ctx.lineTo(rc.x - glassW/2, rc.y); ctx.stroke();
      ctx.restore();
    },
    drawClownNose(ctx, lm) {
      const nose = lm.getNose();
      const tip = nose[3] || nose[Math.floor(nose.length/2)];
      const r = dist(center(lm.getLeftEye()), center(lm.getRightEye())) * 0.18;
      ctx.save(); ctx.fillStyle = '#ff1a1a';
      ctx.beginPath(); ctx.arc(tip.x, tip.y, r, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#cc0000'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    },
    drawCrown(ctx, lm) {
      const le = center(lm.getLeftEye()), re = center(lm.getRightEye());
      const eyeDist = dist(le, re);
      const midX = (le.x + re.x) / 2;
      const topY = Math.min(le.y, re.y) - eyeDist * 1.1;
      const cw = eyeDist * 1.6, ch = eyeDist * 0.7;
      ctx.save(); ctx.fillStyle = '#FFD700'; ctx.strokeStyle = '#DAA520'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(midX - cw/2, topY + ch);
      ctx.lineTo(midX - cw/2, topY + ch*0.3);
      ctx.lineTo(midX - cw/4, topY + ch*0.55);
      ctx.lineTo(midX, topY);
      ctx.lineTo(midX + cw/4, topY + ch*0.55);
      ctx.lineTo(midX + cw/2, topY + ch*0.3);
      ctx.lineTo(midX + cw/2, topY + ch);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // Jewels
      ctx.fillStyle = '#e53e3e';
      ctx.beginPath(); ctx.arc(midX, topY + ch*0.4, eyeDist*0.06, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath(); ctx.arc(midX - cw/4, topY + ch*0.55, eyeDist*0.04, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(midX + cw/4, topY + ch*0.55, eyeDist*0.04, 0, Math.PI*2); ctx.fill();
      ctx.restore();
    },
    drawCatEars(ctx, lm) {
      const le = center(lm.getLeftEye()), re = center(lm.getRightEye());
      const eyeDist = dist(le, re);
      const earH = eyeDist * 0.8;
      const topY = Math.min(le.y, re.y) - eyeDist * 0.8;
      ctx.save();
      // Left ear
      ctx.fillStyle = '#f5a623'; ctx.beginPath();
      ctx.moveTo(le.x - eyeDist*0.3, topY + earH); ctx.lineTo(le.x - eyeDist*0.15, topY - earH*0.3); ctx.lineTo(le.x + eyeDist*0.15, topY + earH);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffcdd2'; ctx.beginPath();
      ctx.moveTo(le.x - eyeDist*0.2, topY + earH*0.7); ctx.lineTo(le.x - eyeDist*0.1, topY + earH*0.1); ctx.lineTo(le.x + eyeDist*0.05, topY + earH*0.7);
      ctx.closePath(); ctx.fill();
      // Right ear
      ctx.fillStyle = '#f5a623'; ctx.beginPath();
      ctx.moveTo(re.x - eyeDist*0.15, topY + earH); ctx.lineTo(re.x + eyeDist*0.15, topY - earH*0.3); ctx.lineTo(re.x + eyeDist*0.3, topY + earH);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffcdd2'; ctx.beginPath();
      ctx.moveTo(re.x - eyeDist*0.05, topY + earH*0.7); ctx.lineTo(re.x + eyeDist*0.1, topY + earH*0.1); ctx.lineTo(re.x + eyeDist*0.2, topY + earH*0.7);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    },
    drawDogFace(ctx, lm) {
      overlays.drawCatEars(ctx, lm); // reuse ears shape
      const nose = lm.getNose();
      const tip = nose[3] || nose[Math.floor(nose.length/2)];
      const eyeDist = dist(center(lm.getLeftEye()), center(lm.getRightEye()));
      // Dog nose (black oval)
      ctx.save(); ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.ellipse(tip.x, tip.y, eyeDist*0.14, eyeDist*0.1, 0, 0, Math.PI*2); ctx.fill();
      // Tongue
      const mouth = lm.getMouth();
      const mouthBottom = mouth[mouth.length - 3] || mouth[Math.floor(mouth.length*0.7)];
      ctx.fillStyle = '#ff6b81';
      ctx.beginPath(); ctx.ellipse(mouthBottom.x, mouthBottom.y + eyeDist*0.2, eyeDist*0.12, eyeDist*0.25, 0, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#e55'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
    },
    drawDevilHorns(ctx, lm) {
      const le = center(lm.getLeftEye()), re = center(lm.getRightEye());
      const eyeDist = dist(le, re);
      const topY = Math.min(le.y, re.y) - eyeDist * 0.7;
      ctx.save(); ctx.fillStyle = '#dc2626';
      // Left horn
      ctx.beginPath(); ctx.moveTo(le.x - eyeDist*0.1, topY + eyeDist*0.5); ctx.quadraticCurveTo(le.x - eyeDist*0.4, topY - eyeDist*0.3, le.x, topY - eyeDist*0.1);
      ctx.lineTo(le.x + eyeDist*0.1, topY + eyeDist*0.5); ctx.closePath(); ctx.fill();
      // Right horn
      ctx.beginPath(); ctx.moveTo(re.x - eyeDist*0.1, topY + eyeDist*0.5); ctx.quadraticCurveTo(re.x + eyeDist*0.4, topY - eyeDist*0.3, re.x, topY - eyeDist*0.1);
      ctx.lineTo(re.x + eyeDist*0.1, topY + eyeDist*0.5); ctx.closePath(); ctx.fill();
      ctx.restore();
    },
    drawHalo(ctx, lm) {
      const le = center(lm.getLeftEye()), re = center(lm.getRightEye());
      const eyeDist = dist(le, re);
      const midX = (le.x + re.x) / 2;
      const topY = Math.min(le.y, re.y) - eyeDist * 1.2;
      ctx.save(); ctx.strokeStyle = '#FFD700'; ctx.lineWidth = 4; ctx.shadowColor = '#FFD700'; ctx.shadowBlur = 15;
      ctx.beginPath(); ctx.ellipse(midX, topY, eyeDist * 0.6, eyeDist * 0.15, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    },
    drawMustache(ctx, lm) {
      const nose = lm.getNose();
      const mouth = lm.getMouth();
      const noseBottom = nose[nose.length - 1] || nose[6];
      const mouthTop = mouth[0];
      const eyeDist = dist(center(lm.getLeftEye()), center(lm.getRightEye()));
      const mx = (noseBottom.x + mouthTop.x) / 2;
      const my = (noseBottom.y + mouthTop.y) / 2;
      const mw = eyeDist * 0.7;
      ctx.save(); ctx.fillStyle = '#3e2723';
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.quadraticCurveTo(mx - mw*0.3, my - eyeDist*0.15, mx - mw/2, my + eyeDist*0.05);
      ctx.quadraticCurveTo(mx - mw*0.2, my + eyeDist*0.08, mx, my + eyeDist*0.03);
      ctx.quadraticCurveTo(mx + mw*0.2, my + eyeDist*0.08, mx + mw/2, my + eyeDist*0.05);
      ctx.quadraticCurveTo(mx + mw*0.3, my - eyeDist*0.15, mx, my);
      ctx.fill(); ctx.restore();
    },
  };

  // ── Pixel Processors ──
  const processors = {
    processMirror(ctx, w, h) {
      const half = ctx.getImageData(0, 0, Math.floor(w/2), h);
      ctx.putImageData(half, 0, 0);
      ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1);
      ctx.putImageData(half, 0, 0); ctx.restore();
    },
    processGlitch(ctx, w, h) {
      for (let i = 0; i < 8; i++) {
        const y = Math.random() * h | 0;
        const sh = (5 + Math.random() * 20) | 0;
        const dx = (Math.random() * 30 - 15) | 0;
        try {
          const slice = ctx.getImageData(0, y, w, sh);
          ctx.putImageData(slice, dx, y);
        } catch(e) {}
      }
      // Color channel shift
      if (Math.random() > 0.5) {
        ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.08;
        ctx.fillStyle = Math.random() > 0.5 ? '#ff0050' : '#00ffff';
        ctx.fillRect(0, 0, w, h); ctx.restore();
      }
    },
    processVaporwave(ctx, w, h) {
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i]   = Math.min(255, d[i] * 0.7 + 80);   // R boost
        d[i+1] = d[i+1] * 0.5;                       // G reduce
        d[i+2] = Math.min(255, d[i+2] * 0.8 + 60);  // B boost
      }
      ctx.putImageData(imgData, 0, 0);
      // Scanlines
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.06)';
      for (let y = 0; y < h; y += 3) { ctx.fillRect(0, y, w, 1); }
      ctx.restore();
    },
    process8Bit(ctx, w, h) {
      const size = 8;
      for (let y = 0; y < h; y += size) {
        for (let x = 0; x < w; x += size) {
          const px = ctx.getImageData(x, y, 1, 1).data;
          ctx.fillStyle = `rgb(${px[0]},${px[1]},${px[2]})`;
          ctx.fillRect(x, y, size, size);
        }
      }
    },
    processRipple(ctx, w, h) {
      const src = ctx.getImageData(0, 0, w, h);
      const dst = ctx.createImageData(w, h);
      const t = Date.now() * 0.003;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const dx = Math.sin(y * 0.05 + t) * 6 | 0;
          const dy = Math.cos(x * 0.05 + t) * 4 | 0;
          const sx = Math.min(w-1, Math.max(0, x + dx));
          const sy = Math.min(h-1, Math.max(0, y + dy));
          const si = (sy * w + sx) * 4;
          const di = (y * w + x) * 4;
          dst.data[di] = src.data[si]; dst.data[di+1] = src.data[si+1];
          dst.data[di+2] = src.data[si+2]; dst.data[di+3] = src.data[si+3];
        }
      }
      ctx.putImageData(dst, 0, 0);
    },
  };

  // ── Helpers ──
  function center(points) {
    let sx = 0, sy = 0;
    for (const p of points) { sx += p.x; sy += p.y; }
    return { x: sx / points.length, y: sy / points.length };
  }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y); ctx.quadraticCurveTo(x+w,y,x+w,y+r);
    ctx.lineTo(x+w,y+h-r); ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    ctx.lineTo(x+r,y+h); ctx.quadraticCurveTo(x,y+h,x,y+h-r);
    ctx.lineTo(x,y+r); ctx.quadraticCurveTo(x,y,x+r,y);
  }

  // ── Face Detection (cached at 5fps) ──
  async function detectLandmarks(video) {
    landmarkFrame++;
    if (landmarkFrame % 6 !== 0 && lastLandmarks) return lastLandmarks;
    if (typeof faceapi === 'undefined' || !video || video.videoWidth === 0) return lastLandmarks;
    try {
      const det = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.3 })).withFaceLandmarks();
      if (det) lastLandmarks = det.landmarks;
    } catch(e) {}
    return lastLandmarks;
  }

  // ── Render Loop ──
  function renderFrame() {
    if (!activeFilter || !filterCanvas || !sourceVideo || sourceVideo.videoWidth === 0) {
      animFrame = requestAnimationFrame(renderFrame);
      return;
    }
    const f = FILTERS[activeFilter];
    if (!f) { animFrame = requestAnimationFrame(renderFrame); return; }

    const vw = sourceVideo.videoWidth, vh = sourceVideo.videoHeight;
    if (filterCanvas.width !== vw) filterCanvas.width = vw;
    if (filterCanvas.height !== vh) filterCanvas.height = vh;

    // Apply CSS filter
    if (f.type === 'css') {
      filterCtx.filter = f.css;
      filterCtx.drawImage(sourceVideo, 0, 0, vw, vh);
      filterCtx.filter = 'none';
    } else if (f.type === 'animated-css') {
      hueRotation = (hueRotation + 3) % 360;
      filterCtx.filter = `saturate(1.5) hue-rotate(${hueRotation}deg)`;
      filterCtx.drawImage(sourceVideo, 0, 0, vw, vh);
      filterCtx.filter = 'none';
    } else if (f.type === 'overlay') {
      filterCtx.drawImage(sourceVideo, 0, 0, vw, vh);
      detectLandmarks(sourceVideo).then(lm => {
        if (lm && overlays[f.draw]) overlays[f.draw](filterCtx, lm, vw, vh);
      });
    } else if (f.type === 'pixel') {
      filterCtx.drawImage(sourceVideo, 0, 0, vw, vh);
      if (processors[f.process]) processors[f.process](filterCtx, vw, vh);
    }

    animFrame = requestAnimationFrame(renderFrame);
  }

  // ── Public API ──
  function init() {
    // Always read from the hidden raw video to avoid feedback loop
    sourceVideo = document.getElementById('raw-local-video');
    if (!sourceVideo) {
      // Fallback: try local-video (but will cause feedback if we swap srcObject)
      sourceVideo = document.getElementById('local-video');
    }
    filterCanvas = document.getElementById('filter-canvas');
    if (!filterCanvas) {
      filterCanvas = document.createElement('canvas');
      filterCanvas.id = 'filter-canvas';
      filterCanvas.style.display = 'none';
      document.body.appendChild(filterCanvas);
    }
    filterCtx = filterCanvas.getContext('2d', { willReadFrequently: true });
  }

  function apply(filterId) {
    if (filterId === activeFilter) { clear(); return; }
    if (!sourceVideo || !filterCanvas) init();
    activeFilter = filterId;
    if (!animFrame) renderFrame();
    updateUI();
  }

  function clear() {
    activeFilter = null;
    lastLandmarks = null;
    if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
    updateUI();
  }

  function getFilteredStream() {
    if (!filterCanvas) return null;
    return filterCanvas.captureStream(30);
  }

  function getActiveFilter() { return activeFilter; }
  function getFilters() { return FILTERS; }

  function updateUI() {
    document.querySelectorAll('.filter-thumb').forEach(el => {
      el.classList.toggle('active', el.dataset.filter === activeFilter);
    });
    const indicator = document.getElementById('filter-active-indicator');
    if (indicator) indicator.classList.toggle('visible', !!activeFilter);
  }

  function cleanup() {
    activeFilter = null;
    lastLandmarks = null;
    landmarkFrame = 0;
    if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
  }

  return { init, apply, clear, cleanup, getFilteredStream, getActiveFilter, getFilters, FILTERS };
})();
