'use strict';
const thought = document.getElementById('thought');
const done = document.getElementById('done');
let closing = null;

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
  if (!text) return;
  show(true);
  closing = setTimeout(() => { closing = null; sam.send('park', ''); show(false); }, 1800);
}

document.getElementById('note').addEventListener('submit', (e) => { e.preventDefault(); finish(); });
addEventListener('blur', finish); // clicking back into your work saves it too
addEventListener('keydown', (e) => { if (e.key === 'Escape') { thought.value = ''; finish(); } });
addEventListener('focus', () => {
  clearTimeout(closing);
  closing = null;
  show(false);
  thought.focus();
});
