'use strict';
const note = document.getElementById('note');
const thought = document.getElementById('thought');
const done = document.getElementById('done');
let closing = null;
let step = ''; // what they were doing when the thought came

function show(saved) {
  thought.hidden = saved;
  done.hidden = !saved;
}
/** Saves what was typed and says so for a moment. With nothing typed it only closes. */
function finish() {
  if (closing) return; // already saved, the box is about to close
  const text = thought.value.trim();
  thought.value = '';
  sam.send('park', text);
  if (!text) { note.classList.add('away'); return; }
  done.textContent = step ? `Kept. Back to: ${step}` : 'Kept. Click the ball to see it.';
  show(true);
  closing = setTimeout(() => {
    note.classList.add('away');
    closing = setTimeout(() => { closing = null; sam.send('park', ''); show(false); }, 190);
  }, 1500);
}

note.addEventListener('submit', (e) => { e.preventDefault(); finish(); });
sam.on('note-away', finish); // clicking back into your work saves it too
addEventListener('keydown', (e) => { if (e.key === 'Escape') { thought.value = ''; finish(); } });
sam.on('note-open', () => {
  clearTimeout(closing);
  closing = null;
  show(false);
  thought.focus();
  void note.offsetWidth; // start from inside the ball
  note.classList.remove('away');
  sam.snapshot().then((s) => { step = s.session && !s.session.rest ? s.session.step : ''; });
});
