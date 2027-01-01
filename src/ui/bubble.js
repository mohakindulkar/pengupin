'use strict';
const $ = (id) => document.getElementById(id);
let answer = null; // what a click on the question does
let size = '';

function timeLeft(s) {
  return s.left < 60 ? 'Last minute' : `${Math.ceil(s.left / 60)} min ${s.rest ? 'of your break ' : ''}left`;
}

function render({ session: s, bubble, settings }) {
  setMotion(settings.motion);
  const about = bubble === 'ask' && s && s.away ? s.away : null;
  answer = about ? ['allow', about.key] : bubble === 'more' ? ['more'] : null;
  $('bubble').classList.toggle('away', !bubble);
  if (!bubble) return; // it keeps its words while it sinks back into the ball
  $('ask').hidden = !answer;
  $('tell').hidden = Boolean(answer);
  if (answer) {
    $('question').textContent = about ? `Is ${nameOf(about)} work today?` : 'Last minute. Need longer?';
    $('step').textContent = about && s.step ? `You were on: ${s.step}` : '';
    $('step').hidden = !$('step').textContent;
    $('yes').textContent = about ? 'Yes' : 'Add 10 min';
  } else {
    $('tell').textContent = bubble === 'kept' ? (s && s.step ? `Kept. Back to: ${s.step}` : 'Kept. Click the ball to see it') : !s ? 'Click to start' : s.paused ? 'Paused. Double-click to go on' : timeLeft(s);
  }
  // The window is only ever as big as the words, so it never blocks a click beside them.
  const { offsetWidth: width, offsetHeight: height } = $('bubble');
  const next = `${width}x${height}`;
  if (next !== size) { size = next; sam.send('bubble-size', { width: width + 1, height }); }
}

$('ask').addEventListener('click', () => answer && sam.send(...answer));
sam.on('state', render);
document.fonts.ready.then(() => sam.snapshot()).then(render);
