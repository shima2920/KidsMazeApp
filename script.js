(function () {
  "use strict";

  const canvas = document.getElementById("maze");
  const ctx = canvas.getContext("2d");
  const wrap = document.getElementById("mazeWrap");
  const modal = document.getElementById("winModal");
  const mission = document.getElementById("mission");
  const hint = document.getElementById("hint");
  const coinCount = document.getElementById("coinCount");
  const timeCount = document.getElementById("timeCount");
  const confettiCanvas = document.getElementById("confetti");
  const confettiCtx = confettiCanvas.getContext("2d");
  const levelData = {
    easy: { size: 13, coins: 5, loops: 7 },
    normal: { size: 19, coins: 10, loops: 3 },
    hard: { size: 25, coins: 15, loops: 0 }
  };
  const directions = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  let grid = [];
  let size = 13;
  let totalCoins = 5;
  let coins = new Set();
  let collected = 0;
  let player = { x: 1, y: 1 };
  let finished = false;
  let gateOpen = false;
  let startedAt = 0;
  let elapsed = 0;
  let timerId = 0;
  let drawFrame = 0;
  let effects = [];
  let confettiFrame = 0;
  let touch = null;
  let audioContext = null;

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  function generateMaze(extraLoops) {
    grid = Array.from({ length: size }, () => Array(size).fill(1));
    grid[1][1] = 0;
    const stack = [{ x: 1, y: 1 }];
    while (stack.length) {
      const here = stack[stack.length - 1];
      const next = shuffle([[0, -2], [2, 0], [0, 2], [-2, 0]]).find(([dx, dy]) => {
        const nx = here.x + dx, ny = here.y + dy;
        return nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && grid[ny][nx] === 1;
      });
      if (!next) { stack.pop(); continue; }
      const [dx, dy] = next;
      grid[here.y + dy / 2][here.x + dx / 2] = 0;
      grid[here.y + dy][here.x + dx] = 0;
      stack.push({ x: here.x + dx, y: here.y + dy });
    }

    const walls = [];
    for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
      if (grid[y][x] === 1 && ((grid[y][x - 1] === 0 && grid[y][x + 1] === 0) || (grid[y - 1][x] === 0 && grid[y + 1][x] === 0))) walls.push([x, y]);
    }
    shuffle(walls).slice(0, extraLoops).forEach(([x, y]) => { grid[y][x] = 0; });
  }

  function placeCoins() {
    const roads = [];
    for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
      if (grid[y][x] === 0 && !(x === 1 && y === 1) && !(x === size - 2 && y === size - 2)) roads.push(`${x},${y}`);
    }
    coins = new Set(shuffle(roads).slice(0, totalCoins));
  }

  function newMaze() {
    modal.hidden = true;
    cancelAnimationFrame(confettiFrame);
    cancelAnimationFrame(drawFrame);
    clearInterval(timerId);
    const name = document.querySelector('input[name="level"]:checked').value;
    const config = levelData[name];
    size = config.size; totalCoins = config.coins;
    generateMaze(config.loops);
    placeCoins();
    player = { x: 1, y: 1 }; collected = 0; finished = false; gateOpen = false;
    startedAt = 0; elapsed = 0; effects = [];
    coinCount.textContent = `0 / ${totalCoins}`;
    timeCount.textContent = "0:00";
    mission.classList.remove("open");
    mission.textContent = "コインを ぜんぶ あつめよう！";
    hint.textContent = matchMedia("(pointer: coarse)").matches ? "めいろを スワイプ！ となりの みちも タップできるよ" : "やじるしキー または WASDで うごかそう！";
    draw();
  }

  function beginTimer() {
    if (startedAt) return;
    startedAt = Date.now();
    timerId = setInterval(() => {
      elapsed = Math.floor((Date.now() - startedAt) / 1000);
      timeCount.textContent = formatTime(elapsed);
    }, 250);
  }

  function formatTime(seconds) { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`; }

  function draw() {
    const maxWidth = Math.min(wrap.clientWidth, 680);
    const landscape = innerWidth > innerHeight && innerHeight < 600;
    const reserved = landscape ? 58 : (innerWidth < 500 ? 315 : 365);
    const maxHeight = Math.max(210, innerHeight - reserved);
    const displaySize = Math.max(210, Math.floor(Math.min(maxWidth, maxHeight, 680)));
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.style.width = displaySize + "px"; canvas.style.height = displaySize + "px";
    canvas.width = Math.floor(displaySize * dpr); canvas.height = Math.floor(displaySize * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cell = displaySize / size;
    ctx.fillStyle = "#05091d"; ctx.fillRect(0, 0, displaySize, displaySize);

    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (grid[y][x]) drawWall(x, y, cell);
      else {
        ctx.fillStyle = (x + y) % 2 ? "#0b1532" : "#0d1939";
        ctx.fillRect(x * cell, y * cell, Math.ceil(cell), Math.ceil(cell));
        ctx.fillStyle = "rgba(69,119,191,.18)";
        ctx.fillRect(x * cell + cell * .46, y * cell, Math.max(1, cell * .08), cell);
      }
    }
    drawStart(cell);
    drawGate(cell);
    coins.forEach(key => { const [x, y] = key.split(",").map(Number); drawCoin(x, y, cell); });
    effects.forEach(effect => drawCoinFlash(effect, cell));
    drawRobot(player.x, player.y, cell);
  }

  function drawWall(x, y, cell) {
    const px = x * cell, py = y * cell;
    ctx.fillStyle = (x + y) % 2 ? "#26335b" : "#202b4e";
    ctx.fillRect(px, py, Math.ceil(cell), Math.ceil(cell));
    ctx.strokeStyle = "rgba(84,141,218,.45)"; ctx.lineWidth = Math.max(.5, cell * .045);
    ctx.strokeRect(px + 1, py + 1, cell - 2, cell - 2);
    ctx.fillStyle = "rgba(63,225,255,.28)";
    ctx.fillRect(px + cell * .14, py + cell * .14, Math.max(1, cell * .1), Math.max(1, cell * .1));
  }

  function drawStart(cell) {
    ctx.strokeStyle = "#29dfff"; ctx.lineWidth = Math.max(1, cell * .1);
    ctx.strokeRect(cell * 1.16, cell * 1.16, cell * .68, cell * .68);
  }

  function drawGate(cell) {
    const x = size - 2, y = size - 2, cx = (x + .5) * cell, cy = (y + .5) * cell;
    ctx.save();
    ctx.shadowBlur = gateOpen ? cell * .8 : 0; ctx.shadowColor = "#ffe14d";
    ctx.strokeStyle = gateOpen ? "#ffe45c" : "#75809e"; ctx.lineWidth = Math.max(2, cell * .17);
    ctx.beginPath(); ctx.arc(cx, cy, cell * .34, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = gateOpen ? "rgba(255,225,71,.38)" : "rgba(60,68,91,.7)";
    ctx.beginPath(); ctx.arc(cx, cy, cell * .25, 0, Math.PI * 2); ctx.fill();
    if (!gateOpen) { ctx.fillStyle = "#c1c7d5"; ctx.font = `bold ${cell * .42}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("🔒", cx, cy); }
    ctx.restore();
  }

  function drawCoin(x, y, cell) {
    const cx = (x + .5) * cell, cy = (y + .5) * cell;
    ctx.save(); ctx.shadowBlur = cell * .42; ctx.shadowColor = "#ffc400";
    ctx.fillStyle = "#ffd83d"; ctx.strokeStyle = "#fff0a0"; ctx.lineWidth = Math.max(1, cell * .08);
    ctx.beginPath(); ctx.arc(cx, cy, cell * .27, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e89e12"; ctx.font = `bold ${cell * .3}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("★", cx, cy);
    ctx.restore();
  }

  function drawCoinFlash(effect, cell) {
    const life = (performance.now() - effect.started) / 420;
    if (life >= 1) return;
    ctx.save(); ctx.globalAlpha = 1 - life; ctx.strokeStyle = "#fff6a0"; ctx.lineWidth = Math.max(2, cell * .11);
    ctx.beginPath(); ctx.arc((effect.x + .5) * cell, (effect.y + .5) * cell, cell * (.3 + life * .7), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }

  function drawRobot(x, y, cell) {
    const cx = (x + .5) * cell, cy = (y + .5) * cell;
    ctx.save(); ctx.shadowBlur = cell * .25; ctx.shadowColor = "#28e4ff";
    ctx.fillStyle = "#dce8f4"; ctx.strokeStyle = "#40ddff"; ctx.lineWidth = Math.max(1, cell * .07);
    ctx.fillRect(cx - cell * .28, cy - cell * .25, cell * .56, cell * .45); ctx.strokeRect(cx - cell * .28, cy - cell * .25, cell * .56, cell * .45);
    ctx.fillStyle = "#15284a"; ctx.fillRect(cx - cell * .2, cy - cell * .16, cell * .4, cell * .17);
    ctx.fillStyle = "#67f3ff"; ctx.beginPath(); ctx.arc(cx - cell * .1, cy - cell * .075, cell * .045, 0, Math.PI * 2); ctx.arc(cx + cell * .1, cy - cell * .075, cell * .045, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#bceaff"; ctx.beginPath(); ctx.moveTo(cx, cy - cell * .25); ctx.lineTo(cx, cy - cell * .36); ctx.stroke();
    ctx.fillStyle = "#ffd84a"; ctx.beginPath(); ctx.arc(cx, cy - cell * .38, cell * .05, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#5170b5"; ctx.fillRect(cx - cell * .21, cy + cell * .2, cell * .14, cell * .12); ctx.fillRect(cx + cell * .07, cy + cell * .2, cell * .14, cell * .12);
    ctx.restore();
  }

  function move(direction) {
    if (finished) return false;
    const [dx, dy] = directions[direction];
    const nx = player.x + dx, ny = player.y + dy;
    if (!grid[ny] || grid[ny][nx] !== 0) return false;
    if (nx === size - 2 && ny === size - 2 && !gateOpen) {
      mission.textContent = `あと ${totalCoins - collected}まい！ コインを あつめよう`;
      return false;
    }
    beginTimer(); player.x = nx; player.y = ny;
    collectCoin(nx, ny); draw();
    if (nx === size - 2 && ny === size - 2 && gateOpen) win();
    return true;
  }

  function collectCoin(x, y) {
    const key = `${x},${y}`;
    if (!coins.delete(key)) return;
    collected++; coinCount.textContent = `${collected} / ${totalCoins}`;
    effects.push({ x, y, started: performance.now() });
    playCoinSound(); animateEffects();
    if (collected === totalCoins) {
      gateOpen = true; mission.textContent = "ゴールが ひらいた！"; mission.classList.add("open");
      playOpenSound();
    } else mission.textContent = `コイン ゲット！ あと ${totalCoins - collected}まい`;
  }

  function animateEffects() {
    cancelAnimationFrame(drawFrame);
    function frame() {
      effects = effects.filter(e => performance.now() - e.started < 430);
      draw();
      if (effects.length) drawFrame = requestAnimationFrame(frame);
    }
    drawFrame = requestAnimationFrame(frame);
  }

  function getAudio() {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioContext) audioContext = new AudioCtor();
    if (audioContext.state === "suspended") audioContext.resume();
    return audioContext;
  }

  function tone(frequency, delay, duration) {
    const audio = getAudio(); if (!audio) return;
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.type = "sine"; oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(.0001, audio.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(.14, audio.currentTime + delay + .015);
    gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + delay + duration);
    oscillator.connect(gain); gain.connect(audio.destination);
    oscillator.start(audio.currentTime + delay); oscillator.stop(audio.currentTime + delay + duration + .02);
  }
  function playCoinSound() { tone(720, 0, .1); tone(1040, .08, .14); }
  function playOpenSound() { tone(520, 0, .16); tone(700, .14, .16); tone(940, .28, .28); }

  function win() {
    finished = true; clearInterval(timerId);
    elapsed = startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0;
    timeCount.textContent = formatTime(elapsed);
    document.getElementById("resultCoins").textContent = `${collected} / ${totalCoins}`;
    document.getElementById("resultTime").textContent = formatTime(elapsed);
    modal.hidden = false; document.getElementById("playAgain").focus(); startConfetti();
  }

  function startConfetti() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    confettiCanvas.width = innerWidth * dpr; confettiCanvas.height = innerHeight * dpr;
    confettiCanvas.style.width = innerWidth + "px"; confettiCanvas.style.height = innerHeight + "px";
    confettiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ["#ffe14d", "#3ee8ff", "#7a73ff", "#ff5d9e", "#fff"];
    const pieces = Array.from({ length: 105 }, () => ({ x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight, w: 6 + Math.random() * 8, speed: 2.5 + Math.random() * 4, spin: Math.random() * 6.28, color: colors[Math.floor(Math.random() * colors.length)] }));
    let frames = 0;
    function animate() {
      confettiCtx.clearRect(0, 0, innerWidth, innerHeight);
      pieces.forEach(p => { p.y += p.speed; p.x += Math.sin(p.y * .025); p.spin += .09; confettiCtx.save(); confettiCtx.translate(p.x, p.y); confettiCtx.rotate(p.spin); confettiCtx.fillStyle = p.color; confettiCtx.fillRect(-p.w / 2, -3, p.w, 6); confettiCtx.restore(); });
      if (++frames < 240 && !modal.hidden) confettiFrame = requestAnimationFrame(animate);
    }
    animate();
  }

  function directionFromDelta(dx, dy) {
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
    return dy > 0 ? "down" : "up";
  }

  canvas.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse") return;
    event.preventDefault(); canvas.setPointerCapture(event.pointerId);
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY, originX: event.clientX, originY: event.clientY, moved: false };
  });
  canvas.addEventListener("pointermove", event => {
    if (!touch || touch.id !== event.pointerId) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const threshold = Math.max(12, rect.width / size * .48);
    const dx = event.clientX - touch.x, dy = event.clientY - touch.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= threshold) {
      move(directionFromDelta(dx, dy)); touch.moved = true; touch.x = event.clientX; touch.y = event.clientY;
    }
  });
  canvas.addEventListener("pointerup", event => {
    if (!touch || touch.id !== event.pointerId) return;
    event.preventDefault();
    if (!touch.moved && Math.hypot(event.clientX - touch.originX, event.clientY - touch.originY) < 14) {
      const rect = canvas.getBoundingClientRect();
      const tx = Math.floor((event.clientX - rect.left) / rect.width * size);
      const ty = Math.floor((event.clientY - rect.top) / rect.height * size);
      const dx = tx - player.x, dy = ty - player.y;
      if (Math.abs(dx) + Math.abs(dy) === 1) move(directionFromDelta(dx, dy));
    }
    touch = null;
  });
  canvas.addEventListener("pointercancel", () => { touch = null; });

  document.addEventListener("keydown", event => {
    const key = event.key.toLowerCase();
    const keyMap = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };
    if (keyMap[key]) { event.preventDefault(); move(keyMap[key]); }
  });
  document.querySelectorAll(".move").forEach(button => button.addEventListener("pointerdown", event => { event.preventDefault(); move(button.dataset.direction); }));
  document.querySelectorAll('input[name="level"]').forEach(input => input.addEventListener("change", newMaze));
  document.getElementById("newMaze").addEventListener("click", newMaze);
  document.getElementById("playAgain").addEventListener("click", newMaze);
  window.addEventListener("resize", draw);
  newMaze();
}());
