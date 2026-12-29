'use strict';
// The ferrofluid sphere: a small ray-marched shape. Its form carries the state, colour only backs it up.
(() => {
  const N = 28;
  const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
  const FRAG = `
precision highp float;
uniform vec2 res;
uniform float time, spike, sag, warm;
uniform vec3 pts[${N}];

float shape(vec3 p) {
  p.y += sag * .16;
  p.y *= 1. + sag * .55;
  p.xz *= 1. - sag * .1;
  float r = length(p);
  if (r > 1.25) return r - 1.12;
  vec3 n = p / max(r, .001);
  float s = 0.;
  for (int i = 0; i < ${N}; i++) {
    float d = max(0., dot(n, pts[i]));
    s += exp((d - 1.) * 38.);
  }
  float swell = sin(n.x * 3. + time * .7) * sin(n.y * 2.6 - time * .5) * .018;
  return (r - (.72 + swell + s * spike * .3)) * .55;
}

vec3 normal(vec3 p) {
  vec2 e = vec2(.004, 0.);
  return normalize(vec3(shape(p + e.xyy) - shape(p - e.xyy), shape(p + e.yxy) - shape(p - e.yxy), shape(p + e.yyx) - shape(p - e.yyx)));
}

// A dark studio: one tall softbox, one low coloured light.
vec3 room(vec3 d) {
  vec3 amber = vec3(1., .66, .2), violet = vec3(.5, .42, .95);
  float box = smoothstep(.55, .8, d.y) * smoothstep(.75, .2, abs(d.x + .35));
  float strip = smoothstep(.12, .0, abs(d.x - .72)) * smoothstep(-.7, .2, d.y);
  vec3 c = vec3(.012, .01, .02) + vec3(.95, .93, 1.) * box * .85;
  c += mix(violet * .7, amber, warm) * strip * .9;
  return c + mix(violet, amber, warm) * smoothstep(-.2, -1., d.y) * .22;
}

void main() {
  vec4 sum = vec4(0.);
  for (int a = 0; a < 2; a++) {
    vec2 uv = (gl_FragCoord.xy + vec2(float(a) * .5 - .25) - .5 * res) / res.y * 2.35;
    vec3 ro = vec3(0., 0., 4.), rd = normalize(vec3(uv, -4.));
    float t = 2.7, near = 1.;
    bool hit = false;
    for (int i = 0; i < 60; i++) {
      float d = shape(ro + rd * t);
      near = min(near, d);
      if (d < .002) { hit = true; break; }
      t += d;
      if (t > 5.4) break;
    }
    if (hit) {
      vec3 p = ro + rd * t, n = normal(p);
      float rim = pow(1. - max(0., dot(n, -rd)), 3.);
      vec3 c = room(reflect(rd, n)) * (.35 + .65 * rim + .25);
      // The rim keeps a black shape visible on a black wallpaper.
      c += mix(vec3(.42, .38, .72), vec3(1., .72, .3), warm) * rim * (.45 + .25 * n.y);
      sum += vec4(pow(c, vec3(.75)), 1.);
    }
  }
  gl_FragColor = sum / 2.;
}`;

  class Blob {
    constructor(canvas) {
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
      if (!gl) throw new Error('WebGL is not available');
      this.gl = gl;
      const prog = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(prog, s);
      }
      gl.linkProgram(prog);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.bindAttribLocation(prog, 0, 'p');
      gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
      this.u = Object.fromEntries(['res', 'time', 'spike', 'sag', 'warm', 'pts'].map((n) => [n, gl.getUniformLocation(prog, n)]));
      const pts = [];
      for (let i = 0; i < N; i++) {
        const y = 1 - ((i + 0.5) / N) * 2, a = i * 2.399963 + 0.6, r = Math.sqrt(1 - y * y);
        pts.push(Math.cos(a) * r, y, Math.sin(a) * r);
      }
      gl.uniform3fv(this.u.pts, pts);
      gl.uniform2f(this.u.res, canvas.width, canvas.height);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    draw(time, { spike, sag, warm }) {
      const { gl, u } = this;
      gl.uniform1f(u.time, time);
      gl.uniform1f(u.spike, spike);
      gl.uniform1f(u.sag, sag);
      gl.uniform1f(u.warm, warm);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  window.Blob3 = Blob;
})();
