'use strict';
const thought = document.getElementById('thought');
document.getElementById('note').addEventListener('submit', (e) => {
  e.preventDefault();
  sam.send('park', thought.value);
  thought.value = '';
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') sam.send('park', ''); });
addEventListener('focus', () => thought.focus());
