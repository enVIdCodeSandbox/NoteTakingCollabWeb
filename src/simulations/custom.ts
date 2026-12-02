import type { SimulationDef } from './types';

export const DEFAULT_CUSTOM_SIM_CODE = `// Custom runnable model! Available: ctx, w, h, t, dt, params (a, b, c), state
// Example: Lissajous / Coupled Harmonic Orbit
ctx.fillStyle = '#090d16';
ctx.fillRect(0, 0, w, h);

const cx = w / 2, cy = h / 2;
const R = Math.min(w, h) * 0.36;

ctx.strokeStyle = 'rgba(56,189,248,0.5)';
ctx.lineWidth = 2;
ctx.beginPath();
for (let i = 0; i <= 240; i++) {
  const u = (i / 240) * Math.PI * 2;
  const x = cx + Math.sin(params.a * u + t * params.c) * R;
  const y = cy + Math.sin(params.b * u) * R;
  if (i === 0) ctx.moveTo(x, y);
  else ctx.lineTo(x, y);
}
ctx.stroke();

const px = cx + Math.sin(params.a * t + t * params.c) * R;
const py = cy + Math.sin(params.b * t) * R;
ctx.fillStyle = '#fbbf24';
ctx.beginPath();
ctx.arc(px, py, 7, 0, Math.PI * 2);
ctx.fill();

ctx.fillStyle = '#cbd5e1';
ctx.font = '11px monospace';
ctx.fillText('Custom Model  t=' + t.toFixed(2) + 's', 12, 20);
`;

export const CUSTOM_SIMULATION: SimulationDef = {
  id: 'custom-sandbox',
  title: 'Custom Math / Science Sandbox',
  category: 'Custom',
  description: 'Write or tweak your own live JS/Canvas formula for any Physics, Chemistry, or Biology concept.',
  equationLatex: String.raw`f(x,t;\,a,b,c)`,
  defaultWidth: 500,
  defaultHeight: 330,
  params: [
    { key: 'a', label: 'Param a', min: 1, max: 10, step: 0.5, defaultValue: 3 },
    { key: 'b', label: 'Param b', min: 1, max: 10, step: 0.5, defaultValue: 2 },
    { key: 'c', label: 'Param c', min: 0, max: 5, step: 0.1, defaultValue: 1.0 },
  ],
  createState: () => ({ t: 0, custom: {}, compiledCode: '', fn: null as any, error: '' }),
  step: (s, dt) => {
    s.t += dt;
  },
  draw: (ctx, w, h, s, p, customCode) => {
    const code = customCode || DEFAULT_CUSTOM_SIM_CODE;
    if (s.compiledCode !== code) {
      s.compiledCode = code;
      s.error = '';
      try {
        s.fn = new Function('ctx', 'w', 'h', 't', 'params', 'state', code);
      } catch (err: any) {
        s.fn = null;
        s.error = err?.message || 'Syntax error';
      }
    }
    if (s.fn) {
      try {
        s.fn(ctx, w, h, s.t, p, s.custom);
      } catch (err: any) {
        s.error = err?.message || 'Runtime error';
      }
    }
    if (s.error) {
      ctx.fillStyle = '#1e1b2e';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fb7185';
      ctx.font = '12px monospace';
      ctx.fillText('Model Error: ' + s.error.slice(0, 64), 14, 30);
    }
  },
};
