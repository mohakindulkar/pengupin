'use strict';
// The panel's frosted glass: what is behind it, blurred and toned down, the light of the fluid on it, and a little grain.
// All of that is one picture, drawn again only when something in it changes, because stacking them anew for every frame is dear.
const Glass = (() => {
  const SOFT = { width: 85, height: 160 }; // small, because it is only soft colour
  // Toned so that words on it can be read whatever is behind: on pure white the dark glass is still dark, and the other way round.
  const TONE = { dark: { base: [13, 12, 15], keep: 0.2 }, light: { base: [170, 169, 174], keep: 0.235 } };
  // The light, from the middle of the ring outwards: dim behind the time, brightest under the ring itself.
  const STOPS = [0, 0.41, 0.64, 0.84, 1];
  const LIGHT = {
    dark: {
      amber: ['104,40,6,.55', '178,76,12,.88', '150,50,22,.46', '120,34,40,.14', '120,34,40,0'],
      violet: ['44,30,110,.6', '84,62,190,.88', '66,44,150,.46', '50,34,120,.14', '50,34,120,0'],
    },
    light: {
      amber: ['255,176,92,.5', '255,156,66,.85', '255,138,74,.42', '255,130,90,.12', '255,130,90,0'],
      violet: ['176,160,255,.5', '150,132,255,.8', '140,120,255,.4', '130,110,255,.1', '130,110,255,0'],
    },
  };
  const soft = new OffscreenCanvas(SOFT.width, SOFT.height);
  let grain = null, shade = 'dark';

  /** Takes in what is behind: see src/glass.js. Nothing is drawn until light().  @returns its average colour, 0 to 1 */
  function see(behind, dark) {
    shade = dark ? 'dark' : 'light';
    const { base, keep } = TONE[shade];
    const plain = dark ? [44, 42, 48] : [226, 224, 230]; // a quiet wall, when there is nothing to see
    const { width, height, data } = behind || { width: 1, height: 1, data: [plain[2], plain[1], plain[0], 0] };
    const dots = new ImageData(width, height), sum = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      const rgb = [data[i + 2], data[i + 1], data[i]];
      const grey = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
      rgb.forEach((v, c) => {
        const out = base[c] + Math.max(0, Math.min(255, grey + (v - grey) * 1.9)) * keep; // blurring dulls colours, so they get a push
        dots.data[i + c] = out;
        sum[c] += out;
      });
      dots.data[i + 3] = 255;
    }
    const small = new OffscreenCanvas(width, height), ctx = soft.getContext('2d');
    small.getContext('2d').putImageData(dots, 0, 0);
    ctx.filter = 'blur(5px)';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, -14, -14, SOFT.width + 28, SOFT.height + 28); // larger, so the blur never runs out at the edges
    return sum.map((v) => v / (width * height) / 255);
  }

  /** One grain to a dot of the screen. */
  function sand(w, h) {
    const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext('2d'), dots = ctx.createImageData(w, h), d = dots.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() + Math.random() - 1;
      d[i] = d[i + 1] = d[i + 2] = v > 0 ? 255 : 0;
      d[i + 3] = Math.abs(v) * (v > 0 ? 30 : shade === 'dark' ? 58 : 26); // on dark glass, dark grains show less
    }
    ctx.putImageData(dots, 0, 0);
    return { canvas, shade };
  }

  /** Draws it. @param y how far down the middle of the ring is  @param size how wide the ring's place is  @param warm 1 for amber, 0 for violet  @param bright 0 to 1 */
  function light(canvas, { y, size, warm, bright }) {
    const scale = window.devicePixelRatio || 1, w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; grain = null; }
    if (!grain || grain.shade !== shade) grain = sand(w, h);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.globalAlpha = 1;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(soft, 0, 0, w, h);
    for (const [name, much] of [['amber', warm], ['violet', 1 - warm]]) {
      if (much < 0.01) continue;
      const glow = ctx.createRadialGradient(w / 2, y * scale, 0, w / 2, y * scale, size * 0.943 * scale);
      LIGHT[shade][name].forEach((c, i) => glow.addColorStop(STOPS[i], `rgba(${c})`));
      ctx.globalAlpha = much * bright;
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(grain.canvas, 0, 0);
  }
  return { see, light };
})();
