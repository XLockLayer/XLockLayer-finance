import { buildMesh, UNIT } from './geometry'

/*
 * A studio, not a scene graph. One mesh, one draw call for the parts, one for the pins.
 * The lights are rectangular softboxes at real positions. Every pixel follows its reflection to those rectangles
 * and blurs the edge by surface roughness along and across the brushing, so a flat plate carries a gradient that
 * travels as the camera moves. Neighbouring parts occlude both the reflections and the ambient light.
 */
export interface Shot {
  /** camera orbit in radians, distance in mark half-heights, focal point */
  yaw: number
  pitch: number
  roll: number
  dist: number
  at: [number, number, number]
  /** lens shift in fractions of the viewport */
  shift: [number, number]
  fov: number
  /** 0 closed, 1 fully open */
  open: number
  /** quarter turns of the key */
  turn: number
  /** how far the key has withdrawn, 0 to 1 */
  gone: number
  /** 0 brushed metal, 1 blackened */
  black: number
  /** light levels: key softbox, front card, rims, sweep */
  key: number
  card: number
  rim: number
  sweep: number
  /** angle of the moving strip from the mirror direction, radians */
  sweepAt: number
  /** angle of the front card from the mirror direction: how the gradient sits on the plates */
  cardAt: number
  /** 0 lit object, 1 pure silhouette */
  shade: number
  /** the key held in front of its seat, 0 to 1 */
  out: number
  /** pool of light on the wall behind: level and position (0 to 1, from the bottom left) */
  wall: number
  wallAt: [number, number]
  /** black flags that keep light off the text: from the bottom and from the left, as [dark until, lit from] in the window */
  floor: [number, number]
  side: [number, number]
  /** 0 dark studio, 1 the wall is the paper of the application */
  lift: number
}

/** Path of each part when the assembly opens, in mark units. One axis, like a movement laid out for service. */
const TRAVEL: [number, number, number][] = [
  [0, 46, -900], [-22, 14, -520], [22, 14, -520], [-26, 0, -110], [26, 0, -110], [-26, -18, 310], [26, -18, 310], [0, 0, 760],
]
/** Pins: owner part, start point (mark units from centre, y up), direction, radius, length. */
const PINS: { part: number; at: [number, number, number]; dir: 'x' | 'y' | 'z'; sign: number; r: number; len: number }[] = [
  { part: 0, at: [-104, 328, 44], dir: 'z', sign: 1, r: 13, len: 120 },
  { part: 0, at: [104, 328, 44], dir: 'z', sign: 1, r: 13, len: 120 },
  { part: 1, at: [-164, 150, 52], dir: 'z', sign: 1, r: 17, len: 130 },
  { part: 2, at: [164, 150, 52], dir: 'z', sign: 1, r: 17, len: 130 },
  { part: 3, at: [-160, -30, 76], dir: 'z', sign: 1, r: 20, len: 130 },
  { part: 4, at: [160, -30, 76], dir: 'z', sign: 1, r: 20, len: 130 },
  { part: 7, at: [0, -156, -64], dir: 'z', sign: -1, r: 30, len: 250 },
]

const VERT = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aTag;
uniform mat4 uVP; uniform vec3 uOff[8]; uniform vec2 uTurn; uniform vec3 uKeyC; uniform mat4 uPin; uniform bool uPins;
out vec3 vP; out vec3 vN; out vec3 vL; flat out int vMat; flat out int vPart;
void main(){
  int part = int(aTag.y + .5); vMat = int(aTag.x + .5); vPart = part;
  vec3 p = aPos, n = aNor; vL = p;
  if (uPins) { p = (uPin * vec4(p, 1.)).xyz; n = normalize(mat3(uPin) * (n / vec3(dot(uPin[0].xyz,uPin[0].xyz), dot(uPin[1].xyz,uPin[1].xyz), dot(uPin[2].xyz,uPin[2].xyz)))); }
  else {
    if (part == 7) { mat2 r = mat2(uTurn.x, uTurn.y, -uTurn.y, uTurn.x); p.xy = r * (p.xy - uKeyC.xy) + uKeyC.xy; n.xy = r * n.xy; }
    p += uOff[part];
  }
  vP = p; vN = n; gl_Position = uVP * vec4(p, 1.);
}`

const FRAG = `#version 300 es
precision highp float; precision highp int;
in vec3 vP; in vec3 vN; in vec3 vL; flat in int vMat; flat in int vPart;
out vec4 o;
uniform vec3 uEye; uniform vec3 uBoxC[8]; uniform vec3 uBoxH[8]; uniform vec2 uTurn; uniform vec3 uKeyC;
uniform vec3 uLC[6]; uniform vec3 uLU[6]; uniform vec3 uLV[6]; uniform float uLI[6];
uniform vec3 uFace; uniform vec3 uEdge; uniform vec3 uFlank; uniform vec3 uDark;
uniform float uBlack; uniform float uShade; uniform vec4 uFlag; uniform vec2 uSize; uniform float uDetail;
uniform sampler2D uGrain; uniform sampler2D uField;
const float U = ${UNIT.toFixed(8)};
float edge(float x){ return .5 + .5 * tanh(clamp(x, -5., 5.)); }
/* light reaching along R from a rectangle, blurred by an elliptical lobe (sT along brushing, sB across) */
float box(int i, vec3 P, vec3 R, vec3 T, vec3 B, float sT, float sB){
  vec3 U_ = uLU[i], V_ = uLV[i]; float lu = length(U_), lv = length(V_); vec3 u = U_/lu, v = V_/lv, n = cross(u, v);
  float dn = dot(R, n); vec3 d = uLC[i] - P; float t = dot(d, n) / (abs(dn) < 1e-3 ? 1e-3 : dn);
  if (t <= 0.) return 0.;
  vec3 q = R * t - d; float a = dot(q, u), b = dot(q, v); float k = t * 1.15;
  float su = k * length(vec2(sT * dot(T, u), sB * dot(B, u))) + .012; float sv = k * length(vec2(sT * dot(T, v), sB * dot(B, v))) + .012;
  return (edge((lu - a)/su) - edge((-lu - a)/su)) * (edge((lv - b)/sv) - edge((-lv - b)/sv)) * smoothstep(0., .12, abs(dn));
}
float sdBox(vec3 p, vec3 h){ vec3 q = abs(p) - h; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.); }
void main(){
  vec2 sp = gl_FragCoord.xy / uSize;
  float flag = smoothstep(uFlag.x, uFlag.y + .001, sp.y) * smoothstep(uFlag.z, uFlag.w + .001, sp.x);
  if (uShade > .995) { o = vec4(0., 0., 0., 1.); return; }
  vec3 V = normalize(uEye - vP), N = normalize(vN); vec2 m = vL.xy / U;
  vec3 T; vec3 tint; float rT, rB, bump = 0.; float ink = 1.;
  vec2 keyL = vL.xy - uKeyC.xy;
  float px = length(fwidth(vP)) / U; /* mark units covered by a pixel */
  if (vMat == 0) {
    bool lying = vPart == 0; bool sun = vPart == 7;
    vec2 dir = sun ? normalize(vec2(-keyL.y, keyL.x) + 1e-5) : lying ? vec2(1., 0.) : vec2(0., 1.);
    vec2 across = vec2(dir.y, -dir.x);
    vec2 uv = sun ? vec2(length(keyL) / U, atan(keyL.y, keyL.x) * 40.) : vec2(dot(m, across), dot(m, dir)) + float(vPart) * 37.;
    float g = texture(uGrain, uv * vec2(1./150., 1./1500.)).r - .5;
    float f = texture(uGrain, uv * vec2(1./34., 1./420.) + .37).r - .5;
    bump = (g * .55 + f * .75 * uDetail * smoothstep(3., .3, px)) * .085;
    T = vec3(dir, 0.); if (sun) T.xy = mat2(uTurn.x, uTurn.y, -uTurn.y, uTurn.x) * T.xy;
    tint = uFace * (1. + (g + f * .6) * .16); rT = .05; rB = sun ? .30 : .26;
    /* engraved line following the outline */
    vec2 fu = vec2(vL.x / U / 528. + .5, .5 - vL.y / U / 748.); float d = texture(uField, fu).r;
    vec2 e = vec2(1.2/352., 0.), k = vec2(0., 1.2/499.);
    vec2 gr = vec2(texture(uField, fu + e).r - texture(uField, fu - e).r, texture(uField, fu - k).r - texture(uField, fu + k).r); gr /= max(length(gr), .001);
    float gd = d - 15.; float wide = max(1.6, px * 1.3); float inG = smoothstep(wide, wide * .3, abs(gd)) * min(1., 2. / wide);
    N = normalize(N + vec3(gr * sign(gd) * inG * .85 * smoothstep(1.15, .5, px) * sign(N.z), 0.)); ink *= 1. - .55 * inG;
  } else if (vMat == 1) { T = normalize(cross(N, vec3(0., 0., 1.))); tint = uEdge; rT = .035; rB = .05; }
  else if (vMat == 2) {
    T = normalize(cross(N, vec3(0., 0., 1.))); tint = uFlank; rT = .07; rB = .30;
    float z = vL.z / U; float line = sin(z * 1.9); bump = line * .05 * smoothstep(1.6, .4, px) + (texture(uGrain, vec2(z / 60., (m.x + m.y) / 900.)).r - .5) * .06;
    float slot = smoothstep(3.2, 2.2, abs(abs(z) - 40.)); ink *= 1. - slot * .7;
  } else { T = normalize(cross(N, vec3(.3, .5, .8))); tint = uEdge; rT = .06; rB = .10; }
  vec3 B = normalize(cross(N, T)); N = normalize(N + B * bump); T = normalize(cross(B, N));
  float aa = min(length(fwidth(N)) * .5, .35); rT += aa; rB += aa;
  float char_ = smoothstep(-.25, .25, uBlack * 1.9 - length(vL.xy - uKeyC.xy) - .2);
  if (vMat == 3) char_ = uBlack;
  float nv = clamp(dot(N, V), 0.02, 1.); vec3 R = reflect(-V, N);
  rT = mix(rT, rT + .12, char_); rB = mix(rB, .34, char_);
  float s1 = 0., s2 = 0.;
  for (int i = 0; i < 6; i++) { if (uLI[i] <= 0.) continue; s1 += uLI[i] * box(i, vP, R, T, B, rT, rB); if (i < 4) s2 += uLI[i] * box(i, vP, N * .55 + R * .45, T, B, .55, .75); }
  /* neighbours: block the reflection, and close down the ambient light */
  float hit = 0., ao = 1.;
  for (int i = 0; i < 8; i++) {
    vec3 p = vP - uBoxC[i], h = uBoxH[i];
    if (i != vPart && flag > .02) { vec3 iR = 1. / (R + vec3(1e-4)); vec3 a = (-h - p) * iR, b = (h - p) * iR; vec3 mn = min(a, b), mx = max(a, b); float t0 = max(max(mn.x, mn.y), mn.z), t1 = min(min(mx.x, mx.y), mx.z); if (t1 > max(t0, 0.)) hit = max(hit, smoothstep(0., .05 + t0 * (rT + rB), t1 - max(t0, 0.))); }
    ao *= clamp(.28 + .72 * sdBox(p - N * .07, h) / .07, 0., 1.) * clamp(.5 + .5 * sdBox(p - N * .22, h) / .22, 0., 1.);
  }
  float occ = mix(1., .13, hit);
  vec3 f0 = mix(tint, uDark, char_); vec3 F = f0 + (1. - f0) * pow(1. - nv, 5.) * mix(.55, .25, char_);
  float room = .012 + .02 * smoothstep(-.4, 1., R.y);
  vec3 c = F * (s1 * .74 * occ + s2 * .30 * ao + room * ao) * ink * mix(.35 + .65 * ao, 1., .35);
  c *= 2.1 * (1. - uShade) * mix(.035, 1., flag);
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); /* filmic shoulder */
  c = pow(clamp(c, 0., 1.), vec3(1./2.2));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  o = vec4(c, 1.);
}`

/* The studio wall: a graded pool of light on black, dithered so it never bands, that can open up to the paper tone. */
const WALL_VERT = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2. - 1., 0., 1.); }`
const WALL_FRAG = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 uSize; uniform vec3 uBlack; uniform vec3 uSlate; uniform vec3 uPaper; uniform vec4 uWall; uniform vec2 uHole; uniform vec4 uFlag;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize; vec2 k = vec2(uSize.x / uSize.y, 1.); k /= max(1., k.x * .62);
  float d = length((uv - uWall.xy) * k * vec2(1., 1.18));
  float pool = exp(-d * d * 5.2) * .8 + exp(-d * d * 1.5) * .28;
  pool *= mix(.12, 1., smoothstep(uFlag.x, uFlag.y + .001, uv.y) * smoothstep(uFlag.z, uFlag.w + .001, uv.x));
  vec3 c = mix(uBlack, uSlate, clamp(pool * uWall.z, 0., 1.));
  float h = length((uv - uHole) * vec2(uSize.x / uSize.y, 1.));
  c = mix(c, uPaper, smoothstep(0., 1., clamp(uWall.w * 2.4 - h * .75 * (1. - uWall.w) - .35 * (1. - uWall.w), 0., 1.)) * step(.0001, uWall.w));
  o = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 200. * (1. - uWall.w), 1.);
}`

const lin = (token: string): [number, number, number] => {
  const n = parseInt(getComputedStyle(document.documentElement).getPropertyValue(token).trim().slice(1), 16)
  return [16, 8, 0].map((s) => Math.pow(((n >> s) & 255) / 255, 2.2)) as [number, number, number]
}
/** Any CSS colour token, resolved by the browser, as 0 to 1 sRGB. */
function srgb(token: string): number[] {
  const el = document.body.appendChild(document.createElement('i'))
  el.style.color = `var(${token})`
  const v = getComputedStyle(el).color
  el.remove()
  const n = (v.match(/-?[\d.]+/g) ?? []).map(Number)
  return v.startsWith('rgb') ? n.slice(0, 3).map((x) => x / 255) : n.slice(0, 3)
}
type M4 = Float32Array
const mul = (a: M4, b: M4): M4 => {
  const o = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!
  return o
}
type V3 = [number, number, number]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l] }
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export interface Studio {
  resize: (w: number, h: number, ratio: number) => void
  draw: (s: Shot) => void
  /** where the centre of each part is on screen, 0 to 1 */
  locate: (part: number) => [number, number]
  dispose: () => void
}

/** Returns null when WebGL2 or the shaders are unavailable; the caller keeps the still pictures. */
export function openStudio(canvas: HTMLCanvasElement, keepPixels = false): Studio | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: keepPixels })
  if (!gl) return null
  const link = (vert: string, frag: string) => {
    const p = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, text)
      gl.compileShader(sh)
      if (import.meta.env.DEV && !gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh))
      gl.attachShader(p, sh)
      gl.deleteShader(sh)
    }
    gl.linkProgram(p)
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null
  }
  const wall = link(WALL_VERT, WALL_FRAG)
  const prog = link(VERT, FRAG)
  if (!prog || !wall) return null
  gl.useProgram(wall)
  const w = Object.fromEntries(['uSize', 'uBlack', 'uSlate', 'uPaper', 'uWall', 'uHole', 'uFlag'].map((n) => [n, gl.getUniformLocation(wall, n)]))
  gl.uniform3fv(w.uBlack!, srgb('--brand-black'))
  gl.uniform3fv(w.uSlate!, srgb('--brand-slate'))
  gl.uniform3fv(w.uPaper!, srgb('--paper'))
  gl.useProgram(prog)
  const at: Record<string, WebGLUniformLocation | null> = {}
  const u = (n: string) => (at[n] ??= gl.getUniformLocation(prog, n))

  const mesh = buildMesh()
  const pinCount = 20 * 15
  const partCount = mesh.count - pinCount
  let keyStart = 0
  while (mesh.data[keyStart * 8 + 7]! < 7) keyStart++
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW)
  ;[[3, 0], [3, 12], [2, 24]].forEach(([n, o], i) => {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, n!, gl.FLOAT, false, 32, o!)
  })

  // Brushing: long soft streaks, generated once. Repeats without a seam.
  const G = 256
  const grain = new Uint8Array(G * G)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const sum = new Float32Array(G * G)
  for (const [step, weight] of [[8, 0.5], [32, 0.35], [128, 0.25]] as const) {
    const rows = G / (256 / step)
    const lattice = Float32Array.from({ length: G * rows }, rnd)
    for (let y = 0; y < G; y++) {
      const f = (y / G) * rows
      const y0 = Math.floor(f)
      const t = f - y0
      const s = t * t * (3 - 2 * t)
      for (let x = 0; x < G; x++) sum[y * G + x]! += weight * (lattice[(y0 % rows) * G + x]! * (1 - s) + lattice[((y0 + 1) % rows) * G + x]! * s)
    }
  }
  for (let i = 0; i < grain.length; i++) grain[i] = Math.max(0, Math.min(255, ((sum[i]! / 1.1 - 0.5) * 1.6 + 0.5) * 255))
  const textures: WebGLTexture[] = []
  const tex = (unit: number, name: string) => {
    const t = gl.createTexture()
    textures.push(t)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.uniform1i(u(name), unit)
  }
  tex(0, 'uGrain')
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, G, G, 0, gl.RED, gl.UNSIGNED_BYTE, grain)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  tex(1, 'uField')
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, mesh.field.w, mesh.field.h, 0, gl.RED, gl.FLOAT, mesh.field.data)
  for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, val)

  const [stone, white, slate, black] = ['--brand-stone', '--brand-white', '--brand-slate', '--brand-black'].map(lin) as [V3, V3, V3, V3]
  const mix = (a: V3, b: V3, t: number) => a.map((x, i) => x + (b[i]! - x) * t)
  gl.uniform3fv(u('uFace'), mix(stone, white, 0.12))
  gl.uniform3fv(u('uEdge'), mix(stone, white, 0.72))
  gl.uniform3fv(u('uFlank'), mix(stone, slate, 0.45))
  gl.uniform3fv(u('uDark'), mix(black, slate, 1.1))
  gl.uniform1f(u('uDetail'), 1)
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.CULL_FACE)

  let aspect = 1
  let vp: M4 = new Float32Array(16)
  const off = new Float32Array(24)

  const offsetOf = (s: Shot, part: number): V3 => {
    const t = TRAVEL[part]!
    // Parts leave in order: key first, then bar and shackle, then the body.
    const order = part === 7 ? 0 : part === 0 ? 0.1 : part < 3 ? 0.3 : 0.5
    const k = Math.min(1, Math.max(0, (s.open - order * 0.6) / (1 - order * 0.6)))
    const e = k * k * (3 - 2 * k)
    const out: V3 = [t[0] * UNIT * e, t[1] * UNIT * e, t[2] * UNIT * e]
    if (part === 7) out[2] += s.out * 210 * UNIT - s.gone ** 3 * 34
    return out
  }

  return {
    resize(w, h, ratio) {
      canvas.width = Math.max(1, Math.round(w * ratio))
      canvas.height = Math.max(1, Math.round(h * ratio))
      aspect = w / h
      gl.viewport(0, 0, canvas.width, canvas.height)
    },
    draw(s) {
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.useProgram(wall)
      gl.disable(gl.DEPTH_TEST)
      gl.uniform2f(w.uSize!, canvas.width, canvas.height)
      gl.uniform4f(w.uWall!, s.wallAt[0], s.wallAt[1], s.wall, s.lift)
      gl.uniform4f(w.uFlag!, ...s.floor, ...s.side)
      gl.uniform2f(w.uHole!, 0.5 + s.shift[0], 0.5 + s.shift[1])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.enable(gl.DEPTH_TEST)
      gl.useProgram(prog)
      const [cy, sy, cp, sp] = [Math.cos(s.yaw), Math.sin(s.yaw), Math.cos(s.pitch), Math.sin(s.pitch)]
      const back: V3 = [sy * cp, sp, cy * cp]
      const eye: V3 = [s.at[0] + back[0] * s.dist, s.at[1] + back[1] * s.dist, s.at[2] + back[2] * s.dist]
      let right = norm(cross([0, 1, 0], back))
      let up = cross(back, right)
      const [cr, sr] = [Math.cos(s.roll), Math.sin(s.roll)]
      ;[right, up] = [[0, 1, 2].map((i) => right[i]! * cr + up[i]! * sr) as V3, [0, 1, 2].map((i) => up[i]! * cr - right[i]! * sr) as V3]
      const view = new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1])
      const f = 1 / Math.tan(s.fov / 2)
      const near = 0.05
      const far = 40
      const proj = new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, -2 * s.shift[0], -2 * s.shift[1], -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0])
      vp = mul(proj, view)
      gl.uniformMatrix4fv(u('uVP'), false, vp)
      gl.uniform3fv(u('uEye'), eye)
      const centres = new Float32Array(24)
      const halves = new Float32Array(24)
      for (let i = 0; i < 8; i++) {
        const o = offsetOf(s, i)
        off.set(o, i * 3)
        const b = mesh.boxes[i]!
        const [x0, x1, y0, y1] = b.core
        centres.set([(x0 + x1) / 2 + o[0], (y0 + y1) / 2 + o[1], b.c[2] + o[2]], i * 3)
        halves.set([(x1 - x0) / 2, (y1 - y0) / 2, b.h[2]], i * 3)
      }
      gl.uniform3fv(u('uOff'), off)
      gl.uniform3fv(u('uBoxC'), centres)
      gl.uniform3fv(u('uBoxH'), halves)
      const key = mesh.boxes[7]!
      gl.uniform3fv(u('uKeyC'), key.c)
      gl.uniform2f(u('uTurn'), Math.cos((s.turn * Math.PI) / 2), Math.sin((s.turn * Math.PI) / 2))
      gl.uniform1f(u('uBlack'), s.black)
      gl.uniform1f(u('uShade'), s.shade)
      gl.uniform4f(u('uFlag'), ...s.floor, ...s.side)
      gl.uniform2f(u('uSize'), canvas.width, canvas.height)

      // The set: softboxes placed around the object. Each is centre, half width, half height, level.
      // The card stands where a flat plate mirrors the camera, so its soft edge falls across the plates.
      const side = s.yaw <= 0 ? 1 : -1
      const [ca, ce] = [-s.yaw + s.cardAt * side, -s.pitch * 0.9 + 0.16]
      const card: V3 = [Math.sin(ca) * Math.cos(ce) * 6 + s.at[0] * 0.6, Math.sin(ce) * 6 + s.at[1] * 0.6, Math.cos(ca) * Math.cos(ce) * 6]
      const x = s.sweepAt
      const lights: [V3, V3, V3, number][] = [
        [[-0.6 * side, 5.2, 1.6], [2.6, 0, 0], [0, 0.35, 1.7], 1.5 * s.key], // overhead softbox
        [card, [1.35 * Math.cos(ca), 0, -1.35 * Math.sin(ca)], [0, 2.5, 0], 1.05 * s.card], // card on the mirror angle
        [[4.6 * side, 0.8, -0.9], [0.3, 0, 0.75 * side], [0, 3, 0], 3.2 * s.rim], // rim, far side
        [[-5 * side, 0.9, 1.2], [0.5, 0, 1.5 * side], [0, 2.2, 0], 0.62 * s.rim], // strip for the near flanks
        [[0, -4, 2], [2.6, 0, 0], [0, 0.4, 0.5], 0.8 * s.rim], // low strip under the object
        [[Math.sin(ca + x) * 6, 0.2, Math.cos(ca + x) * 6], [0.26 * Math.cos(ca + x), 0.1, -0.26 * Math.sin(ca + x)], [-0.4, 3.4, 0], 4 * s.sweep], // travelling strip
      ]
      gl.uniform3fv(u('uLC'), lights.flatMap((l) => l[0]))
      gl.uniform3fv(u('uLU'), lights.flatMap((l) => l[1]))
      gl.uniform3fv(u('uLV'), lights.flatMap((l) => l[2]))
      gl.uniform1fv(u('uLI'), lights.map((l) => l[3]))

      gl.uniform1i(u('uPins'), 0)
      // The key is the last part in the buffer; once it is gone it is not drawn.
      gl.drawArrays(gl.TRIANGLES, 0, s.gone > 0.98 ? keyStart : partCount)
      if (s.open > 0.02 || s.out > 0.02) {
        gl.uniform1i(u('uPins'), 1)
        const reach = Math.min(1, s.open * 1.6 + s.out)
        for (const p of PINS) {
          if (s.open <= 0.02 && p.part !== 7) continue
          const o = p.part * 3
          const [r, l] = [p.r * UNIT, p.len * UNIT * reach * p.sign]
          const a: V3 = p.dir === 'x' ? [l, 0, 0] : p.dir === 'y' ? [0, l, 0] : [0, 0, l]
          const b: V3 = p.dir === 'x' ? [0, r, 0] : p.dir === 'y' ? [0, 0, r] : [r, 0, 0]
          const c = norm(cross(a, b)).map((q) => q * r)
          gl.uniformMatrix4fv(u('uPin'), false, new Float32Array([...a, 0, ...b, 0, ...c, 0, p.at[0] * UNIT + off[o]!, p.at[1] * UNIT + off[o + 1]!, p.at[2] * UNIT + off[o + 2]!, 1]))
          gl.drawArrays(gl.TRIANGLES, partCount, pinCount)
        }
      }
    },
    locate(part) {
      const b = mesh.boxes[part]!
      const p = [b.c[0] + off[part * 3]!, b.c[1] + off[part * 3 + 1]!, b.c[2] + b.h[2] + off[part * 3 + 2]!]
      const [x, y, , w] = [0, 1, 2, 3].map((r) => vp[r]! * p[0]! + vp[4 + r]! * p[1]! + vp[8 + r]! * p[2]! + vp[12 + r]!) as [number, number, number, number]
      return [(x / w) * 0.5 + 0.5, 0.5 - (y / w) * 0.5]
    },
    dispose() {
      textures.forEach((t) => gl.deleteTexture(t))
      gl.deleteBuffer(buf)
      gl.deleteVertexArray(vao)
      gl.deleteProgram(prog)
      gl.deleteProgram(wall)
    },
  }
}
