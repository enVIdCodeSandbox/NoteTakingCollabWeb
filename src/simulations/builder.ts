import type { CustomSimConfig } from '../types/canvas';

export const USER_BUILT_SIM_ID = 'user-built-sim';

export const DEFAULT_BUILDER_CONFIG: CustomSimConfig = {
  mode: 'ode',
  equationLatex: String.raw`\dot{x} = a x - b x y, \quad \dot{y} = c x y - d y`,
  params: [
    { key: 'a', label: 'Growth a', min: 0.1, max: 3, step: 0.1, defaultValue: 1.2 },
    { key: 'b', label: 'Interaction b', min: 0.1, max: 2, step: 0.05, defaultValue: 0.5 },
    { key: 'c', label: 'Gain c', min: 0.1, max: 2, step: 0.05, defaultValue: 0.3 },
    { key: 'd', label: 'Decay d', min: 0.1, max: 2, step: 0.05, defaultValue: 0.6 },
  ],
  odeVars: [
    { name: 'x', initial: 3.5, expr: 'a * x - b * x * y', color: '#38bdf8' },
    { name: 'y', initial: 1.8, expr: 'c * x * y - d * y', color: '#f472b6' },
  ],
  bodies: [
    { name: 'Star', x: 0.5, y: 0.5, vx: 0, vy: 0, mass: 12, charge: 0, radius: 12, color: '#fbbf24', fixed: true },
    { name: 'Planet A', x: 0.74, y: 0.5, vx: 0, vy: -0.52, mass: 1, charge: 0, radius: 7, color: '#38bdf8', fixed: false },
    { name: 'Planet B', x: 0.2, y: 0.5, vx: 0, vy: 0.42, mass: 1.5, charge: 0, radius: 8, color: '#34d399', fixed: false },
  ],
  physicsLaws: {
    gravityY: 0,
    drag: 0,
    centralG: 0.006,
    coulombK: 0,
    springK: 0,
    bounceWalls: true,
  },
  code: `ctx.fillStyle = '#090d16';
ctx.fillRect(0, 0, w, h);
ctx.strokeStyle = '#38bdf8';
ctx.lineWidth = 2.5;
ctx.beginPath();
for (let x = 0; x < w; x += 2) {
  const u = (x / w) * Math.PI * 4;
  const y = h / 2 + Math.sin(u * params.a - t * 3) * Math.cos(u * params.b * 0.5) * (h * 0.32);
  if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
}
ctx.stroke();`,
};

function evalMathExpr(expr: string, scope: Record<string, number>): number {
  try {
    const keys = Object.keys(scope);
    const vals = keys.map((k) => scope[k]);
    const fn = new Function(
      ...keys,
      'sin',
      'cos',
      'tan',
      'exp',
      'log',
      'sqrt',
      'abs',
      'pow',
      'PI',
      `return (${expr});`
    );
    const out = Number(
      fn(...vals, Math.sin, Math.cos, Math.tan, Math.exp, Math.log, Math.sqrt, Math.abs, Math.pow, Math.PI)
    );
    return Number.isFinite(out) ? out : 0;
  } catch {
    return 0;
  }
}

export function createBuiltSimState(config: CustomSimConfig) {
  if (config.mode === 'ode') {
    const vars: Record<string, number> = {};
    for (const v of config.odeVars || []) {
      vars[v.name] = v.initial;
    }
    return { mode: 'ode', t: 0, vars, hist: [] as Record<string, number>[] };
  }
  if (config.mode === 'physics2d') {
    return {
      mode: 'physics2d',
      t: 0,
      bodies: (config.bodies || []).map((b) => ({ ...b, trail: [] as { x: number; y: number }[] })),
    };
  }
  return { mode: 'code', t: 0, custom: {}, compiled: '', fn: null as any, error: '' };
}

export function stepBuiltSim(
  state: any,
  dt: number,
  params: Record<string, number>,
  config: CustomSimConfig
) {
  const h = Math.min(dt, 0.04);
  state.t += h;

  if (config.mode === 'ode' && state.mode === 'ode') {
    const odeVars = config.odeVars || [];
    const sub = 4;
    const sh = h / sub;
    for (let s = 0; s < sub; s++) {
      const scope: Record<string, number> = { t: state.t, ...params, ...state.vars };
      const next: Record<string, number> = {};
      for (const v of odeVars) {
        const d = evalMathExpr(v.expr, scope);
        next[v.name] = Math.max(-1e4, Math.min(1e4, (state.vars[v.name] ?? v.initial) + d * sh));
      }
      state.vars = next;
    }
    state.hist.push({ ...state.vars });
    if (state.hist.length > 260) state.hist.shift();
    return;
  }

  if (config.mode === 'physics2d' && state.mode === 'physics2d') {
    const laws = config.physicsLaws || DEFAULT_BUILDER_CONFIG.physicsLaws!;
    const bodies = state.bodies || [];
    const sub = 4;
    const sh = h / sub;

    for (let s = 0; s < sub; s++) {
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        if (a.fixed) continue;
        let ax = -laws.drag * a.vx;
        let ay = laws.gravityY - laws.drag * a.vy;

        // Spring to center
        if (laws.springK) {
          ax += -laws.springK * (a.x - 0.5);
          ay += -laws.springK * (a.y - 0.5);
        }

        // Pairwise gravity + Coulomb
        for (let j = 0; j < bodies.length; j++) {
          if (i === j) continue;
          const b = bodies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const r2 = dx * dx + dy * dy + 0.0025;
          const r = Math.sqrt(r2);
          if (laws.centralG) {
            const f = (laws.centralG * b.mass) / r2;
            ax += (f * dx) / r;
            ay += (f * dy) / r;
          }
          if (laws.coulombK && a.charge && b.charge) {
            const f = (-laws.coulombK * a.charge * b.charge) / (Math.max(0.1, a.mass) * r2);
            ax += (f * dx) / r;
            ay += (f * dy) / r;
          }
        }

        a.vx += ax * sh;
        a.vy += ay * sh;
        a.x += a.vx * sh;
        a.y += a.vy * sh;

        if (laws.bounceWalls) {
          if (a.x < 0.04) {
            a.x = 0.04;
            a.vx = Math.abs(a.vx) * 0.96;
          } else if (a.x > 0.96) {
            a.x = 0.96;
            a.vx = -Math.abs(a.vx) * 0.96;
          }
          if (a.y < 0.04) {
            a.y = 0.04;
            a.vy = Math.abs(a.vy) * 0.96;
          } else if (a.y > 0.96) {
            a.y = 0.96;
            a.vy = -Math.abs(a.vy) * 0.96;
          }
        }
      }
    }

    for (const b of bodies) {
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 180) b.trail.shift();
    }
  }
}

export function drawBuiltSim(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: any,
  params: Record<string, number>,
  config: CustomSimConfig
) {
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, w, h);

  if (config.mode === 'ode' && state.mode === 'ode') {
    const vars = config.odeVars || [];
    const pad = 28;
    const split = vars.length >= 2 ? Math.floor(w * 0.64) : w - pad;
    const gh = h - pad * 2;

    // Time series
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(pad, pad, split - pad - 8, gh);

    let minV = 0;
    let maxV = 1;
    for (const row of state.hist) {
      for (const v of vars) {
        const val = row[v.name] ?? 0;
        if (val < minV) minV = val;
        if (val > maxV) maxV = val;
      }
    }
    const span = Math.max(1e-3, maxV - minV);

    if (state.hist.length > 1) {
      for (const v of vars) {
        ctx.strokeStyle = v.color || '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        state.hist.forEach((row: Record<string, number>, i: number) => {
          const px = pad + ((split - pad - 8) * i) / 260;
          const py = pad + gh - (((row[v.name] ?? 0) - minV) / span) * gh;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
    }

    // Phase portrait if >= 2 vars
    if (vars.length >= 2) {
      const pw = w - split - pad;
      ctx.strokeStyle = '#334155';
      ctx.strokeRect(split, pad, pw, gh);
      const v0 = vars[0].name;
      const v1 = vars[1].name;
      if (state.hist.length > 1) {
        ctx.strokeStyle = '#a78bfa';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        state.hist.forEach((row: Record<string, number>, i: number) => {
          const px = split + (((row[v0] ?? 0) - minV) / span) * pw;
          const py = pad + gh - (((row[v1] ?? 0) - minV) / span) * gh;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
      ctx.fillStyle = '#a78bfa';
      ctx.font = '10px monospace';
      ctx.fillText(`${v0} vs ${v1}`, split + 4, 18);
    }

    // Legend HUD
    ctx.font = '11px monospace';
    vars.forEach((v, idx) => {
      ctx.fillStyle = v.color || '#38bdf8';
      ctx.fillText(`${v.name}=${(state.vars[v.name] ?? 0).toFixed(2)}`, pad + idx * 86, 18);
    });
    return;
  }

  if (config.mode === 'physics2d' && state.mode === 'physics2d') {
    // Subtle grid
    ctx.strokeStyle = 'rgba(148,163,184,0.1)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    for (const b of state.bodies || []) {
      if (b.trail.length > 1) {
        ctx.strokeStyle = b.color + '88';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        b.trail.forEach((pt: { x: number; y: number }, i: number) => {
          if (i === 0) ctx.moveTo(pt.x * w, pt.y * h);
          else ctx.lineTo(pt.x * w, pt.y * h);
        });
        ctx.stroke();
      }
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x * w, b.y * h, b.radius || 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '10px monospace';
      ctx.fillText(b.name, b.x * w + (b.radius || 7) + 4, b.y * h + 3);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.fillText(`2D Physics Model   t=${state.t.toFixed(1)}s`, 12, 18);
    return;
  }

  // Code mode
  const code = config.code || DEFAULT_BUILDER_CONFIG.code!;
  if (state.compiled !== code) {
    state.compiled = code;
    state.error = '';
    try {
      state.fn = new Function('ctx', 'w', 'h', 't', 'params', 'state', code);
    } catch (err: any) {
      state.fn = null;
      state.error = err?.message || 'Syntax error';
    }
  }
  if (state.fn) {
    try {
      state.fn(ctx, w, h, state.t, params, state.custom);
    } catch (err: any) {
      state.error = err?.message || 'Runtime error';
    }
  }
  if (state.error) {
    ctx.fillStyle = '#fb7185';
    ctx.font = '12px monospace';
    ctx.fillText('Error: ' + state.error.slice(0, 68), 14, 28);
  }
}
