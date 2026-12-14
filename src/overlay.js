const card = document.getElementById('card');
const mascot = document.getElementById('mascot');
const drinkBtn = document.getElementById('drinkBtn');
const snoozeBtn = document.getElementById('snoozeBtn');
const closeBtn = document.getElementById('closeBtn');
const bubbleText = document.getElementById('bubbleText');

let currentState = null;

function fileUrl(p) {
  if (!p) return '';
  let path = p.replace(/\\/g, '/');
  if (!path.startsWith('/')) path = '/' + path;
  return encodeURI('file://' + path);
}

function playBeep() {
  if (!currentState || !currentState.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.28);
    });
    setTimeout(() => ctx.close().catch(() => {}), 800);
  } catch (e) {}
}

function renderState(s) {
  currentState = s;
  const goalMl = s.goalMl || (s.goalGlasses * s.drinkMl) || 2000;
  const todayMl = s.todayMl || 0;
  const snoozeMin = s.snoozeMin || 5;
  snoozeBtn.textContent = `${snoozeMin}m`;
  snoozeBtn.title = `Snooze ${snoozeMin} min`;
  if (todayMl >= goalMl && goalMl > 0) {
    bubbleText.textContent = 'Goal reached! One more sip?';
  } else {
    bubbleText.textContent = 'Drink water!';
  }
}

function show(data) {
  renderState(data);
  if (data.stickerPath) {
    mascot.src = fileUrl(data.stickerPath);
  }
  card.classList.remove('hidden');
  void card.offsetWidth;
  card.classList.add('show');
  playBeep();
}

function hide() {
  card.classList.remove('show');
  card.classList.add('hidden');
}

drinkBtn.addEventListener('click', () => {
  const amount = currentState ? currentState.drinkMl : 250;
  window.waterBreak.drink(amount);
});

snoozeBtn.addEventListener('click', () => {
  const mins = currentState ? (currentState.snoozeMin || 5) : 5;
  window.waterBreak.snooze(mins);
});

closeBtn.addEventListener('click', () => {
  window.waterBreak.close();
});

window.waterBreak.onShow((data) => show(data));
window.waterBreak.onHide(() => hide());
window.waterBreak.onState((data) => {
  if (currentState) renderState({ ...currentState, ...data });
  else currentState = data;
});

window.waterBreak.getState().then((s) => { if (s) renderState(s); }).catch(() => {});
