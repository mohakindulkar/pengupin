'use strict';
// The black ferrofluid, drawn two ways: as the sphere on the desktop, and as the pool in the panel.
(() => {
  const N = 28;
  let noChip = false; // no graphics chip, so the processor draws everything: go smaller and slower
  const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

  // One dark studio lights both, so they read as the same material.
  const ROOM = `
uniform float warm;
const vec3 AMBER = vec3(1., .66, .2), VIOLET = vec3(.5, .42, .95);
vec3 room(vec3 d) {
  float box = smoothstep(.55, .8, d.y) * smoothstep(.75, .2, abs(d.x + .35));
  float strip = smoothstep(.12, .0, abs(d.x - .72)) * smoothstep(-.7, .2, d.y);
  vec3 c = vec3(.012, .01, .02) + vec3(.95, .93, 1.) * box * .85;
  c += mix(VIOLET * .7, AMBER, warm) * strip * .9;
  return c + mix(VIOLET, AMBER, warm) * smoothstep(-.2, -1., d.y) * .22;
}`;

  const SPHERE = `
precision highp float;
uniform vec2 res;
uniform float time, spike, sag, size, turn;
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
  for (int i = 0; i < ${N}; i++) s += pts[i].w * exp((max(0., dot(n, pts[i].xyz)) - 1.) * 38.);
  float slosh = sin(n.x * 3. + time * .9) * sin(n.y * 2.6 - time * .7) * .03 * min(1., spike * 4.);
  return (r - (.72 + slosh + s * .3)) * .55;
}
// Oil-like swirls that turn with the ball. Without them a smooth ball would look still.
vec3 swirl(vec3 n) {
  float ct = cos(.4), st = sin(.4), c = cos(turn), s = sin(turn);
  vec3 q = vec3(n.x * ct + n.y * st, n.y * ct - n.x * st, n.z);
  q = vec3(q.x * c - q.z * s, q.y, q.z * c + q.x * s);
  float flow = sin(q.y * 3.4 + 1.9 * sin(q.x * 2.4 + time * .35) + 1.3 * sin(q.z * 2.9 - time * .25));
  return mix(VIOLET, AMBER, smoothstep(-.6, .6, q.x + q.z * .4)) * smoothstep(.25, 1., flow);
}
vec3 normal(vec3 p) {
  vec2 e = vec2(.004, 0.);
  return normalize(vec3(shape(p + e.xyy) - shape(p - e.xyy), shape(p + e.yxy) - shape(p - e.yxy), shape(p + e.yyx) - shape(p - e.yyx)));
}
void main() {
  // Drawn at twice the size or more and shrunk by the browser, which smooths the edges.
  vec2 uv = (gl_FragCoord.xy - .5 * res) / res.y * 3.4 / size; // most of the window is room to grow into
  gl_FragColor = vec4(0.);
  if (length(uv) > 1.35) return;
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
  vec3 c = room(reflect(rd, n)) * (.6 + .65 * rim);
  c += swirl(p / length(p)) * mix(.34, .08, min(1., spike * 2.)) * (1. - sag);
  // The rim keeps a black shape visible on a black wallpaper.
  c += mix(vec3(.42, .38, .72), vec3(1., .72, .3), warm) * rim * (.45 + .25 * n.y);
  gl_FragColor = vec4(pow(c, vec3(.75)), 1.);
}`;

  // Spikes stand up from the left edge to where the magnet is. Beyond it the fluid lies flat.
  const POOL = `
precision highp float;
uniform vec2 res;
uniform float time, height, magnet, beat;
${ROOM}
float hash(vec2 c) { return fract(sin(dot(c, vec2(12.99, 78.23))) * 43758.5); }
float surface(vec2 q) {
  float h = sin(q.x * 1.7 + time * .5) * sin(q.y * 2.3 - time * .4) * .02;
  float row0 = floor(q.y / .5 + .5);
  for (int j = -1; j <= 1; j++) {
    float cy = row0 + float(j);
    float shift = mod(cy, 2.) * .3;
    float col0 = floor((q.x - shift) / .6 + .5);
    for (int i = -1; i <= 1; i++) {
      float cx = col0 + float(i);
      vec2 at = vec2(cx * .6 + shift, cy * .5);
      float d = length(q - at);
      if (d > .62) continue;
      float reach = smoothstep(.3, -.3, at.x - magnet) * smoothstep(-5.6, .4, at.x - magnet);
      float row = exp(-at.y * at.y * .5);
      float life = .84 + .16 * sin(time * 1.1 + hash(vec2(cx, cy)) * 6.28) + beat * .1;
      float cone = 1. - d / .62;
      h += height * reach * row * life * (.95 * pow(cone, 5.) + .1 * cone * cone);
    }
  }
  return h;
}
void main() {
  vec2 uv = (gl_FragCoord.xy - .5 * res) / res.y;
  vec3 ro = vec3(0., 1.55, 3.3);
  vec3 f = normalize(vec3(0., .16, 0.) - ro), r = vec3(1., 0., 0.), u = cross(r, f);
  vec3 rd = normalize(f * 2.05 + r * uv.x + u * uv.y);
  float t = max(0., (ro.y - 1.1) / max(.001, -rd.y));
  bool hit = false;
  for (int i = 0; i < 56; i++) {
    vec3 p = ro + rd * t;
    float d = p.y - surface(p.xz);
    if (d < .004 + t * .001) { hit = true; break; }
    t += d * .5;
    if (t > 7.) break;
  }
  if (!hit) { gl_FragColor = vec4(0.); return; }
  vec3 p = ro + rd * t;
  vec2 e = vec2(.008, 0.);
  vec3 n = normalize(vec3(surface(p.xz - e) - surface(p.xz + e), 2. * e.x, surface(p.xz - e.yx) - surface(p.xz + e.yx)));
  float rim = pow(1. - max(0., dot(n, -rd)), 3.);
  vec3 out_ = reflect(rd, n);
  // A long low lamp behind the pool, so still fluid shows a line of light.
  float lamp = smoothstep(.07, .0, abs(out_.y - .34)) * smoothstep(1., .2, abs(out_.x));
  vec3 c = vec3(.012, .01, .02) + mix(VIOLET, AMBER, warm) * lamp * .6;
  c += vec3(.95, .93, 1.) * smoothstep(.72, .97, out_.y) * smoothstep(.5, .0, abs(out_.x + .3)) * .55;
  c += mix(VIOLET, AMBER, warm) * smoothstep(.35, .9, out_.x) * .75 * smoothstep(.01, .15, 1. - n.y);
  c += VIOLET * smoothstep(.35, .95, -out_.x) * .3 * smoothstep(.01, .15, 1. - n.y);
  c += mix(VIOLET, AMBER, warm) * rim * .12;
  float far = smoothstep(-2.4, -.9, p.z);
  gl_FragColor = vec4(pow(c, vec3(.75)) * far, far);
}`;

  function program(canvas, frag, uniforms, minScale, maxScale) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL is not available');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (info && /swiftshader|basic render|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) noChip = true;
    const scale = noChip ? minScale / 2 : Math.min(maxScale, Math.max(minScale, window.devicePixelRatio || 1));
    canvas.width = canvas.clientWidth * scale;
    canvas.height = canvas.clientHeight * scale;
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
    gl.uniform2f(gl.getUniformLocation(prog, 'res'), canvas.width, canvas.height);
    gl.viewport(0, 0, canvas.width, canvas.height);
    return { gl, draw(values) { for (const [k, v] of Object.entries(values)) gl.uniform1f(u[k], v); gl.drawArrays(gl.TRIANGLES, 0, 3); }, u };
  }

  class Sphere {
    constructor(canvas) {
      this.p = program(canvas, SPHERE, ['time', 'spike', 'sag', 'size', 'turn', 'warm', 'pts'], 2, 3);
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
      this.p.draw({ time, turn, ...values });
    }
  }

  class Pool {
    constructor(canvas) { this.p = program(canvas, POOL, ['time', 'height', 'magnet', 'beat', 'warm'], 1, 1.5); }
    draw(values) { this.p.draw(values); }
  }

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
   * Calls draw(seconds since the last frame) about 30 times a second: smooth at these sizes, and half the work of 60.
   * It waits for each frame to reach the screen, so a slow graphics chip gets fewer frames instead of a growing queue.
   */
  function animate(draw) {
    let last = performance.now();
    const frame = (t) => {
      requestAnimationFrame(frame);
      if (t - last < (noChip ? 62 : 30)) return;
      const dt = Math.min(0.2, (t - last) / 1000);
      last = t;
      draw(dt, t / 1000);
    };
    requestAnimationFrame(frame);
  }

  window.Fluid = { Sphere, Pool, Pulse, animate };
})();
