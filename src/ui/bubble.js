'use strict';
const ask = document.getElementById('ask');
const tell = document.getElementById('tell');
let key = null;
let size = '';

function timeLeft(s) {
  const m = Math.ceil(s.left / 60);
  return s.left < 60 ? 'Almost done' : `${m} min left`;
}

function render({ session: s, bubble }) {
  key = bubble === 'ask' && s && s.away ? s.away.key : null;
  ask.hidden = !key;
  tell.hidden = bubble !== 'tell';
  if (key) {
    document.getElementById('question').textContent = `Is ${nameOf(s.away)} work today?`;
    const step = document.getElementById('step');
    step.textContent = `You were on: ${s.step}`;
    step.hidden = !s.step;
    ask.title = 'Click for yes';
  }
  tell.textContent = !s ? 'Click to start' : s.paused ? 'Paused. Double-click to go on' : timeLeft(s);
  // The window is only ever as big as the words, so it never blocks a click beside them.
  const box = document.getElementById('bubble').getBoundingClientRect();
  const next = `${Math.ceil(box.width)}x${Math.ceil(box.height)}`;
  if (bubble && next !== size) { size = next; sam.send('bubble-size', { width: Math.ceil(box.width), height: Math.ceil(box.height) }); }
}

ask.addEventListener('click', () => key && sam.send('allow', key));
sam.on('state', render);
document.fonts.ready.then(() => sam.snapshot()).then(render);
