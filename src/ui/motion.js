'use strict';
// Windows can switch animations off, and then every page is told to keep still. In this app the movement says things,
// so it has a switch of its own, under Sound and movement.
const still = { matches: false };
function setMotion(on) {
  still.matches = !on;
  document.documentElement.classList.toggle('still', !on);
}
