import { WebGLPhotoProcessor, hasActivePhotoEdits } from '../photo-editor.js';
import { clamp } from './timeline.js';
import { drawn, paintMask } from './mask.js';

export const bands = ['Đỏ', 'Cam', 'Vàng', 'Lục', 'Ngọc', 'Lam', 'Tím', 'Hồng'];
export const hues = [0, 30, 60, 120, 180, 240, 280, 325];
export const wheels = ['Vùng tối', 'Trung tính', 'Vùng sáng', 'Toàn ảnh'];
export const identity = [
  [0, 0],
  [1, 1],
];

// Cubic Hermite, with zero tangent at extrema to avoid ringing.
export function curveValue(points, x) {
  const i = points.findIndex((p) => p[0] >= x);
  if (i < 0) return points.at(-1)[1];
  if (!i) return points[0][1];
  const slope = (j) => (points[j + 1][1] - points[j][1]) / (points[j + 1][0] - points[j][0]);
  const tangent = (j) => {
    if (!j || j === points.length - 1) return slope(j ? j - 1 : 0);
    const a = slope(j - 1),
      b = slope(j);
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  };
  const a = points[i - 1],
    b = points[i],
    dx = b[0] - a[0],
    t = (x - a[0]) / dx;
  return clamp(
    a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t) + dx * t * (1 - t) * ((1 - t) * tangent(i - 1) - t * tangent(i)),
    0,
    1,
  );
}

export function bandAt([r, g, b]) {
  const m = Math.max(r, g, b),
    d = m - Math.min(r, g, b);
  const hue = !d ? 0 : (360 + 60 * (m === r ? (g - b) / d : m === g ? 2 + (b - r) / d : 4 + (r - g) / d)) % 360;
  const distance = (h) => Math.min(Math.abs(hue - h), 360 - Math.abs(hue - h));
  return hues.indexOf(hues.reduce((a, b) => (distance(a) <= distance(b) ? a : b)));
}

const declarations = `
uniform vec3 u_hsl[8];
uniform vec3 u_wheel[4];
uniform int u_log;
uniform sampler2D u_curves;
uniform sampler2D u_zoneTexture;
uniform vec4 u_region;
uniform vec3 u_shape;
vec3 gradeVideo(vec3 orig, vec3 rgb, vec2 uv) {
  float hi = max(rgb.r, max(rgb.g, rgb.b)), lo = min(rgb.r, min(rgb.g, rgb.b));
  float d = hi-lo;
  if (d > 0.0001) {
    float h = hi == rgb.r ? (rgb.g-rgb.b)/d : hi == rgb.g ? 2.0+(rgb.b-rgb.r)/d : 4.0+(rgb.r-rgb.g)/d;
    h = mod(h*60.0, 360.0);
    const float hues[9] = float[9](${hues.map((h) => h + '.0').join(',')},360.0);
    vec3 adj = vec3(0.);
    for (int i=0; i<8; ++i) {
      if (h >= hues[i] && h < hues[i+1]) {
        adj = mix(u_hsl[i],u_hsl[(i+1)%8],smoothstep(hues[i],hues[i+1],h));
      }
    }
    float l = (hi+lo)*0.5, s = d/max(0.00001,1.0-abs(2.0*l-1.0));
    l = clamp(l+adj.z*min(1.,d*6.),0.,1.);
    vec3 k = mod((h+adj.x)/30.0 + vec3(0.,8.,4.),12.);
    rgb = l - min(l,1.-l)*clamp(s*(1.+adj.y),0.,1.)*clamp(min(k-3.,9.-k),-1.,1.);
  }
  float y = dot(rgb,vec3(.299,.587,.114));
  float dark = 1.-smoothstep(.0,u_log==1?.36:.65,y);
  float light = smoothstep(u_log==1?.64:.35,1.,y);
  rgb += dark*u_wheel[0] + (1.-dark-light)*u_wheel[1] + light*u_wheel[2] + u_wheel[3];
  vec3 x = (clamp(rgb,0.,1.)*255.+.5)/256.;
  rgb = vec3(texture(u_curves,vec2(x.r,.5)).r,texture(u_curves,vec2(x.g,.5)).g,texture(u_curves,vec2(x.b,.5)).b);
  if (u_shape.x > 0.) {
    vec2 p = abs((uv-u_region.xy)/u_region.zw);
    float dist = u_shape.x==1. ? length(p) : max(p.x,p.y);
    float inside = 1.-smoothstep(1.-max(.001,u_shape.y),1.,dist);
    if(u_shape.x==3.) inside=texture(u_zoneTexture,uv).a;
    rgb = mix(orig,rgb,u_shape.z > .5 ? 1.-inside : inside);
  }
  return rgb;
}`;

export const processor = new WebGLPhotoProcessor({
  declarations,
  init(gl, prog) {
    for (const k of ['hsl', 'wheel', 'curves', 'region', 'shape', 'log'])
      this[k] = gl.getUniformLocation(prog, 'u_' + k);
    this.map = gl.createTexture();
    this.zone = gl.createTexture();
    this.bitmap = document.createElement('canvas');
    this.buffer = document.createElement('canvas');
    gl.uniform1i(gl.getUniformLocation(prog, 'u_zoneTexture'), 3);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.zone);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.maskId = null;
    gl.uniform1i(this.curves, 2);
    this.last = null;
  },
  bind(gl, p) {
    gl.uniform3fv(
      this.hsl,
      bands.flatMap((_, i) => [p['h' + i] || 0, (p['s' + i] || 0) / 100, (p['l' + i] || 0) / 200]),
    );
    gl.uniform3fv(
      this.wheel,
      wheels.flatMap((_, i) => {
        const x = (p['wx' + i] || 0) / 360,
          y = (p['wy' + i] || 0) / 360,
          z = (p['wz' + i] || 0) / 400;
        return [z + x, z - 0.5 * x - 0.866 * y, z - 0.5 * x + 0.866 * y];
      }),
    );
    gl.uniform1i(this.log, +!!p.log);
    gl.uniform3f(
      this.shape,
      p.zone === 'oval' ? 1 : p.zone === 'rect' ? 2 : drawn(p.zone) ? 3 : 0,
      (p.soft ?? 20) / 100,
      +!!p.invert,
    );
    if (drawn(p.zone)) {
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      const id = JSON.stringify([w, h, p.zone, p.zoneText, p.strokes, p.polygon, p.soft, p.cx, p.cy, p.cw, p.ch]);
      if (this.maskId !== id) {
        const scale = Math.min(1, 2048 / Math.max(w, h));
        this.bitmap.width = this.buffer.width = Math.max(1, Math.round(w * scale));
        this.bitmap.height = this.buffer.height = Math.max(1, Math.round(h * scale));
        paintMask(this.bitmap.getContext('2d'), p);
        const ctx = this.buffer.getContext('2d');
        ctx.filter = 'blur(' + ((p.soft ?? 20) * Math.min(w, h) * scale) / 1800 + 'px)';
        ctx.drawImage(this.bitmap, 0, 0);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.zone);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.buffer);
        this.maskId = id;
      }
    }
    gl.uniform4f(this.region, (p.cx ?? 50) / 100, (p.cy ?? 50) / 100, (p.cw ?? 60) / 200, (p.ch ?? 60) / 200);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    const id = JSON.stringify(p.curves || {});
    if (this.last === id) return;
    const bytes = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      const x = curveValue(p.curves?.Y ?? identity, i / 255);
      ['R', 'G', 'B'].forEach(
        (k, j) => (bytes[i * 4 + j] = Math.round(255 * curveValue(p.curves?.[k] ?? identity, x))),
      );
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    this.last = id;
  },
});

export function needsGrade(c) {
  return hasActivePhotoEdits(c) || !!c.curves || Object.keys(c).some((k) => /^(?:[hsl]|w[xyz])\d$/.test(k) && c[k]);
}
