'use strict';
const note = document.getElementById('note');
const thought = document.getElementById('thought');
const drop = document.getElementById('drop');
let closing = null;
let at = { ball: 156, under: false }; // where the ball is

/** Saves what was typed, and it falls into the ball. With nothing typed the box only closes. */
function finish() {
  if (closing) return; // already on its way
  const text = thought.value.trim();
  thought.value = '';
  sam.send('park', text);
  if (!text) { note.classList.add('away'); return; }
  const fall = still.matches ? 0 : swallow();
  closing = setTimeout(() => { closing = null; note.classList.add('away'); sam.send('park', ''); }, fall);
}
/** @returns how long it takes, in milliseconds */
function swallow() {
  note.classList.add('gone');
  const width = note.clientWidth - 16, size = 18, x = at.ball - 8 - size / 2, down = at.under ? -1 : 1;
  const line = { left: '8px', width: `${width}px`, height: '40px', marginTop: '0px', borderRadius: '20px', opacity: 1, transform: 'none' };
  const bead = { left: `${x + 8}px`, width: `${size}px`, height: `${size}px`, marginTop: '11px', borderRadius: '20px', opacity: 1 };
  drop.style.right = 'auto';
  drop.animate([
    { ...line, easing: 'cubic-bezier(.6, 0, .3, 1)' },
    { ...bead, transform: 'none', offset: 0.5, easing: 'cubic-bezier(.3, 0, .6, 1)' },
    { ...bead, transform: `translateY(${-7 * down}px) scale(1.12, .9)`, offset: 0.64, easing: 'cubic-bezier(.6, 0, .9, .6)' }, // a breath before it lets go
    { ...bead, transform: `translateY(${52 * down}px) scale(.72, 1.5)`, offset: 0.94 },
    { ...bead, transform: `translateY(${66 * down}px) scale(.3)`, opacity: 0 },
  ], { duration: 560 });
  return 530; // just before the end, when it meets the ball
}

note.addEventListener('submit', (e) => { e.preventDefault(); finish(); });
note.addEventListener('pointerdown', (e) => { if (e.target === note) finish(); }); // beside the box
sam.on('note-away', finish); // clicking back into your work saves it too
addEventListener('keydown', (e) => { if (e.key === 'Escape') { thought.value = ''; finish(); } });
sam.on('note-open', (where) => {
  clearTimeout(closing);
  closing = null;
  at = where;
  note.style.setProperty('--ball', `${at.ball}px`);
  note.classList.toggle('under', at.under);
  note.classList.remove('gone');
  thought.focus();
  void note.offsetWidth; // start from inside the ball
  note.classList.remove('away');
});
sam.on('state', (s) => setMotion(s.settings.motion));
sam.snapshot().then((s) => setMotion(s.settings.motion));
