'use strict';
// The black ferrofluid, drawn two ways: as the sphere on the desktop, and as the ring in the panel.
(() => {
  const N = 28;
  let noChip = false; // no graphics chip, so the processor draws everything: go smaller and slower
  const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

  // One dark studio lights both, so they are the same material: a soft white lamp above left, a coloured one low on the right.
  const ROOM = `
uniform float warm;
const vec3 AMBER = vec3(1., .6, .14), VIOLET = vec3(.46, .36, 1.);
vec3 room(vec3 d) {
  float lamp = smoothstep(.87, .96, dot(d, vec3(-.43, .58, .69)));
  float strip = smoothstep(.1, .02, abs(dot(d, vec3(.74, -.5, .45)) - .84)) * smoothstep(.0, .3, d.z);
  float back = smoothstep(.25, .0, abs(d.z - .3)) * smoothstep(.2, .9, -d.x);
  return vec3(.01, .009, .016) + vec3(.95, .96, 1.) * lamp + mix(VIOLET, AMBER, warm) * strip * 1.05 + VIOLET * back * .28;
}`;

  const SPHERE = `
precision highp float;
uniform vec2 res;
uniform float time, spike, sag, size, turn, tall;
uniform vec4 pts[${N}]; // direction, and how tall this spike is
${ROOM}
float shape(vec3 p) {
  p.y += sag * .16;
  p.y *= 1. + sag * .55;
  p.xz *= 1. - sag * .1;
  float r = length(p);
  if (r > 1.35) return r - 1.2;
  vec3 n = p / max(r, .001);
  float s = 0.;
  if (tall > .001) for (int i = 0; i < ${N}; i++) {
    float k = dot(n, pts[i].xyz) - 1.;
    if (k > -.24) s += pts[i].w * exp(k * 38.); // further away a spike adds about a ten-thousandth
  }
  float slosh = sin(n.x * 3. + time * .9) * sin(n.y * 2.6 - time * .7) * .03 * min(1., spike * 4.);
  return (r - (.72 + slosh + s * .3)) * .55;
}
// Oil-like swirls that turn with the ball. Without them a smooth ball would look still.
vec3 swirl(vec3 n) {
  float ct = cos(.4), st = sin(.4), c = cos(turn), s = sin(turn);
  vec3 q = vec3(n.x * ct + n.y * st, n.y * ct - n.x * st, n.z);
  q = vec3(q.x * c - q.z * s, q.y, q.z * c + q.x * s);
  float flow = sin(q.y * 3.4 + 1.9 * sin(q.x * 2.4 + time * .35) + 1.3 * sin(q.z * 2.9 - time * .25));
  return mix(VIOLET, AMBER, smoothstep(-.6, .6, q.x + q.z * .4)) * smoothstep(.45, 1., flow);
}
vec3 normal(vec3 p) {
  vec2 e = vec2(.004, 0.);
  return normalize(vec3(shape(p + e.xyy) - shape(p - e.xyy), shape(p + e.yxy) - shape(p - e.yxy), shape(p + e.yyx) - shape(p - e.yyx)));
}
void main() {
  // Drawn at twice the size or more and shrunk by the browser, which smooths the edges.
  vec2 uv = (gl_FragCoord.xy - .5 * res) / res.y * 3.4 / size; // most of the window is room to grow into
  gl_FragColor = vec4(0.);
  if (length(uv) > .87 + .42 * tall) return; // nothing of it reaches further
  vec3 ro = vec3(0., 0., 4.), rd = normalize(vec3(uv, -4.));
  float t = 2.8;
  bool hit = false;
  for (int i = 0; i < 44; i++) {
    float d = shape(ro + rd * t);
    if (d < .003) { hit = true; break; }
    t += d;
    if (t > 4.6) break;
  }
  if (!hit) return;
  vec3 p = ro + rd * t, n = normal(p);
  float rim = pow(1. - max(0., dot(n, -rd)), 3.);
  vec3 c = room(reflect(rd, n));
  c += swirl(p / length(p)) * mix(.3, .06, min(1., spike * 2.)) * (1. - sag);
  // The rim keeps a black shape visible on a black wallpaper.
  c += mix(vec3(.42, .38, .72), vec3(1., .72, .3), warm) * rim * (.34 + .16 * n.y);
  gl_FragColor = vec4(pow(c, vec3(.8)), 1.);
}`;

  const VIEW = 2.72; // how much of the ring's world the canvas shows, in ring radiuses
  // The ring in the panel. Sam itself goes round it and draws a trail of fluid from the top. As with the real thing,
  // spikes stand only where the magnet is, which is the ball. The trail behind it just ripples.
  const RING = `
precision highp float;
uniform vec2 res;
uniform float time, height, hours, grip;
uniform vec3 beats, ground;
const float TAU = 6.28318;
${ROOM}
float hash(float n) { return fract(sin(n * 91.3) * 47453.5); }
float melt(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
mat2 spin(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
// One spike from the middle outwards along d, wide at the foot and thin at the tip.
float spike(vec3 q, vec3 d, float len, float wide) {
  float h = clamp(dot(q, d) / len, 0., 1.);
  return length(q - d * len * h) - wide * pow(1. - h, 1.6) - .004;
}
vec3 sam; // where the ball is
float ball(vec3 p) {
  vec3 q = p - sam;
  float r = .135 * (1. + .12 * grip + .1 * beats.x * height), far = length(q) - r;
  float stands = height * .2;
  if (far > stands + .12) return far - stands; // too far away to matter: skip the spikes
  float d = far;
  if (stands > .002) {
    q.xy *= spin(time * .35);
    // Folded, so that two rows of spikes cost as much as two spikes.
    float a = atan(q.y, q.x), n = TAU / 8.;
    float id = floor(a / n + .5), b = a - id * n;
    vec3 f = vec3(length(q.xy) * vec2(cos(b), sin(b)), q.z);
    float life = .8 + .2 * sin(time * 1.9 + hash(mod(id, 8.)) * TAU);
    d = melt(d, spike(f, vec3(1., 0., 0.), r + stands * life * (.45 + beats.x), r * .62), .05);
    float id2 = floor(a / n), b2 = a - (id2 + .5) * n;
    f = vec3(length(q.xy) * vec2(cos(b2), sin(b2)), q.z);
    life = .8 + .2 * sin(time * 1.5 + hash(mod(id2, 8.) + 20.) * TAU);
    d = melt(d, spike(f, vec3(.72, 0., .69), r + stands * life * (.4 + beats.y), r * .6), .05);
    d = melt(d, spike(q, vec3(0., 0., 1.), r + stands * (.3 + beats.z), r * .5), .05);
  }
  return d;
}
float shape(vec3 p) {
  float rr = length(p.xy), a = mod(atan(p.x, p.y) + TAU, TAU), tip = fract(hours) * TAU;
  float behind = mod(tip - a + TAU, TAU), reach = min(1., hours) * TAU;
  float on = reach > .01 ? clamp(1. - behind / reach, 0., 1.) : 0.;
  float laps = min(3., max(0., hours - 1.));
  float swell = (sin(a * 7. + time * 1.1) * .006 + sin(a * 4. - time * .7) * .005) * on;
  // Full behind the ball, then thinning out to a thread. Every full hour leaves the thread a little thicker.
  float thick = .012 + .011 * laps + .068 * on * (.35 + .65 * on) + swell;
  thick += height * on * exp(-behind * 2.2) * (.012 + .012 * beats.y) * sin(behind * 24. - time * 5.); // ripples run back from the ball
  float d = length(vec2(rr - 1., p.z)) - thick;
  return melt(d, ball(p), .1);
}
// Felt over at least a dot of the screen: on the thin thread a highlight is smaller than that and would break up into specks.
vec3 normal(vec3 p, float px) {
  vec2 e = vec2(1., -1.) * max(.003, px * .9);
  return normalize(e.xyy * shape(p + e.xyy) + e.yyx * shape(p + e.yyx) + e.yxy * shape(p + e.yxy) + e.xxx * shape(p + e.xxx));
}
void main() {
  float px = ${VIEW} / res.y;
  vec2 uv = (gl_FragCoord.xy - .5 * res) * px;
  float tip = fract(hours) * TAU;
  sam = vec3(sin(tip), cos(tip), .02);
  gl_FragColor = vec4(0.);
  // Nothing reaches further than this, so most of the picture costs nothing.
  float off = abs(length(uv) - 1.);
  if (off > .3 && length(uv - sam.xy) > .5) return;
  vec3 ro = vec3(0., 0., 6.), rd = normalize(vec3(uv, 0.) - ro);
  float t = 5.55, near = 1.;
  bool hit = false;
  for (int i = 0; i < 40; i++) {
    float d = shape(ro + rd * t);
    near = min(near, d);
    if (d < .003) { hit = true; break; }
    t += max(d, .004) * .85;
    if (t > 6.15) break;
  }
  if (!hit) {
    // It lies on the tray, so it darkens the metal close to it.
    float shade = .4 * pow(smoothstep(.13, .0, shape(vec3(uv + vec2(-.012, .022), -.03))), 1.5);
    float edge = smoothstep(px, 0., near);
    gl_FragColor = vec4(vec3(.01) * edge, max(edge, shade));
    return;
  }
  vec3 p = ro + rd * t, n = normal(p, px), to = reflect(rd, n);
  vec3 c = room(to) + ground * smoothstep(-.3, -.95, to.z) * .1; // a little of the tray shows in it
  float rim = pow(1. - max(0., dot(n, -rd)), 3.);
  c += mix(VIOLET, AMBER, warm) * rim * .16 * smoothstep(-.2, .8, n.x - n.y);
  c += vec3(.42, .45, .52) * rim * (1. - smoothstep(.2, .7, ground.g)) * .7; // on a dark tray only its edge tells it apart
  gl_FragColor = vec4(pow(c, vec3(.8)), 1.);
}`;

  /** @param finer how many times sharper than the screen to draw, which the browser then smooths. Without a graphics chip it draws half of minScale. */
  function program(canvas, frag, uniforms, minScale, maxScale, finer = 1) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL is not available');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (info && /swiftshader|basic render|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) noChip = true;
    const scale = noChip ? minScale / 2 : Math.min(maxScale, Math.max(minScale, (window.devicePixelRatio || 1) * finer));
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(uniforms.map((n) => [n, gl.getUniformLocation(prog, n)]));
    const res = gl.getUniformLocation(prog, 'res');
    const size = (by) => {
      canvas.width = canvas.clientWidth * by;
      canvas.height = canvas.clientHeight * by;
      gl.uniform2f(res, canvas.width, canvas.height);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    size(scale);
    return { gl, scale, size, draw(values) { for (const [k, v] of Object.entries(values)) gl.uniform1f(u[k], v); gl.drawArrays(gl.TRIANGLES, 0, 3); }, u };
  }

  class Sphere {
    constructor(canvas) {
      this.canvas = canvas;
      this.p = program(canvas, SPHERE, ['time', 'spike', 'sag', 'size', 'turn', 'warm', 'tall', 'pts'], 2, 3);
      this.dirs = [];
      for (let i = 0; i < N; i++) {
        const y = 1 - ((i + 0.5) / N) * 2, a = i * 2.399963 + 0.6, r = Math.sqrt(1 - y * y);
        this.dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]);
      }
      this.pts = new Float32Array(N * 4);
    }

    /** @param turn radians  @param spikes heights of the three sets of spikes  @param spike 0 to 1, how much music shows */
    draw({ time, turn, spikes, ...values }) {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [ct, st] = [Math.cos(0.4), Math.sin(0.4)]; // a tilted axis, like a globe
      this.dirs.forEach(([x, y, z], i) => {
        const [x1, z1] = [x * c + z * s, z * c - x * s];
        this.pts.set([x1 * ct - y * st, x1 * st + y * ct, z1, Math.min(1.25, spikes[i % 3] * (0.85 + 0.15 * Math.sin(time * 1.3 + i * 2.1)))], i * 4);
      });
      this.p.gl.uniform4fv(this.p.u.pts, this.pts);
      this.p.draw({ time, turn, tall: Math.max(...spikes), ...values });
    }
  }

  /** The ring in the panel, seen from above. One unit is the ring's radius, and the canvas is RING.view units across. */
  class Ring {
    constructor(canvas) {
      this.p = program(canvas, RING, ['time', 'height', 'hours', 'grip', 'warm', 'ground', 'beats'], 1.5, 3, 2);
    }
    /** @param hours how far Sam has gone round, one turn an hour  @param height 0 to 1, how high the spikes stand  @param grip 0 to 1, swells when held  @param beats kick, snare and hats, 0 to 1  @param ground the colour it lies on */
    draw({ beats, ground, ...values }) {
      this.p.gl.uniform3fv(this.p.u.beats, beats);
      this.p.gl.uniform3fv(this.p.u.ground, ground);
      this.p.draw(values);
    }
    /** For a graphics chip that cannot keep up: fewer dots, once. */
    coarser() { if (this.p.scale > 1) this.p.size(this.p.scale = Math.max(1, this.p.scale / 2)); }
  }
  Ring.VIEW = VIEW;

  /** Turns loudness into a beat, 0 to 1: up at once on a hit, then back down before the next. */
  class Pulse {
    constructor() { this.low = 0; this.high = 0.01; this.beat = 0; }
    step(loud, dt) {
      // Measured against the quietest and loudest of the last few seconds, so it works at any level.
      this.low = Math.min(loud, this.low + (loud - this.low) * (1 - Math.exp(-dt / 1.5)));
      this.high = Math.max(loud, this.high + (loud - this.high) * (1 - Math.exp(-dt / 2.5)), 0.003);
      const now = Math.max(0, (loud - this.low) / Math.max(this.high - this.low, 0.003)) ** 1.4;
      this.beat = now > this.beat ? this.beat + (now - this.beat) * (1 - Math.exp(-dt * 60)) : this.beat * Math.exp(-dt * 8);
      return this.beat;
    }
  }

  /**
   * Calls draw(seconds since the last frame, time) as often as it asks for: it returns how many frames a second it needs next,
   * and 0 stops everything until wake(). Between frames nothing runs at all.
   * It waits for each frame to reach the screen, so a slow graphics chip gets fewer frames instead of a growing queue.
   */
  function animate(draw) {
    let last = performance.now(), gap = 0, asleep = false;
    const next = () => setTimeout(() => requestAnimationFrame(frame), Math.max(0, gap - 12));
    const frame = (t) => {
      if (t - last < gap - 3) return requestAnimationFrame(frame);
      const dt = Math.min(0.2, (t - last) / 1000);
      last = t;
      const rate = draw(dt, t / 1000);
      asleep = !rate;
      if (asleep) return;
      gap = Math.max(1000 / rate, noChip ? 62 : 0);
      next();
    };
    requestAnimationFrame(frame);
    return { wake() { if (asleep) { asleep = false; last = performance.now() - 33; requestAnimationFrame(frame); } } };
  }

  window.Fluid = { Sphere, Ring, Pulse, animate };
})();
