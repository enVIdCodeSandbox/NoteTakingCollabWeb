import type { SimulationDef } from './types';

function evalCalcFn(mode: number, x: number): number {
  const m = Math.round(mode);
  if (m === 0) return 0.12 * x * x + 0.8;
  if (m === 1) return Math.sin(x) + 1.4;
  if (m === 2) return 0.04 * x * x * x - 0.35 * x + 1.6;
  return 2.6 * Math.exp(-0.22 * x * x);
}

function evalCalcDeriv(mode: number, x: number): number {
  const h = 1e-4;
  return (evalCalcFn(mode, x + h) - evalCalcFn(mode, x - h)) / (2 * h);
}

function exactIntegral(mode: number, a: number, b: number): number {
  const N = 200;
  const h = (b - a) / N;
  let sum = evalCalcFn(mode, a) + evalCalcFn(mode, b);
  for (let i = 1; i < N; i++) {
    sum += (i % 2 === 0 ? 2 : 4) * evalCalcFn(mode, a + i * h);
  }
  return (sum * h) / 3;
}

export const CALCULUS_SIMULATIONS: SimulationDef[] = [
  // 1. Riemann Sums & Definite Integral (Calc AB / 1)
  {
    id: 'calc-riemann-ftc',
    title: 'Riemann Sums & Definite Integral',
    category: 'Calculus (1/2/3)',
    description: 'Left, Right, Midpoint & Trapezoidal Riemann approximations converging to the definite integral.',
    equationLatex: String.raw`\int_{a}^{b} f(x)\,dx = \lim_{n\to\infty}\sum_{i=1}^{n} f(x_i^*)\,\Delta x`,
    defaultWidth: 520,
    defaultHeight: 330,
    params: [
      { key: 'n', label: 'Subintervals n', min: 2, max: 50, step: 1, defaultValue: 8 },
      { key: 'a', label: 'Lower a', min: -4, max: 2, step: 0.25, defaultValue: -1.5 },
      { key: 'b', label: 'Upper b', min: 0.5, max: 5, step: 0.25, defaultValue: 3.5 },
      { key: 'method', label: 'Method (L/R/M/T)', min: 0, max: 3, step: 1, defaultValue: 2 },
      { key: 'fnMode', label: 'Function (0–3)', min: 0, max: 3, step: 1, defaultValue: 1 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, _s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const xMin = -5;
      const xMax = 6;
      const yMin = -0.6;
      const yMax = 3.8;
      const padL = 32;
      const padB = 28;
      const padT = 32;
      const gw = w - padL - 16;
      const gh = h - padT - padB;

      const sx = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * gw;
      const sy = (y: number) => padT + gh - ((y - yMin) / (yMax - yMin)) * gh;

      // Axes
      ctx.strokeStyle = 'rgba(148,163,184,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padL, sy(0));
      ctx.lineTo(padL + gw, sy(0));
      ctx.moveTo(sx(0), padT);
      ctx.lineTo(sx(0), padT + gh);
      ctx.stroke();

      const a = Math.min(p.a, p.b - 0.25);
      const b = Math.max(p.b, a + 0.25);
      const n = Math.max(2, Math.round(p.n));
      const dx = (b - a) / n;
      const method = Math.round(p.method);
      const methodNames = ['Left', 'Right', 'Midpoint', 'Trapezoid'];

      let approx = 0;
      const y0 = sy(0);

      for (let i = 0; i < n; i++) {
        const x0 = a + i * dx;
        const x1 = x0 + dx;
        const px0 = sx(x0);
        const px1 = sx(x1);

        if (method === 3) {
          const f0 = evalCalcFn(p.fnMode, x0);
          const f1 = evalCalcFn(p.fnMode, x1);
          approx += 0.5 * (f0 + f1) * dx;
          ctx.beginPath();
          ctx.moveTo(px0, y0);
          ctx.lineTo(px0, sy(f0));
          ctx.lineTo(px1, sy(f1));
          ctx.lineTo(px1, y0);
          ctx.closePath();
          ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        } else {
          const sampleX = method === 0 ? x0 : method === 1 ? x1 : (x0 + x1) * 0.5;
          const fVal = evalCalcFn(p.fnMode, sampleX);
          approx += fVal * dx;
          const py = sy(fVal);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.fillRect(px0, Math.min(y0, py), px1 - px0, Math.abs(y0 - py));
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
          ctx.lineWidth = 1.1;
          ctx.strokeRect(px0, Math.min(y0, py), px1 - px0, Math.abs(y0 - py));
        }
      }

      // Curve
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const x = xMin + (i / 180) * (xMax - xMin);
        const y = evalCalcFn(p.fnMode, x);
        if (i === 0) ctx.moveTo(sx(x), sy(y));
        else ctx.lineTo(sx(x), sy(y));
      }
      ctx.stroke();

      const exact = exactIntegral(p.fnMode, a, b);
      const err = Math.abs(approx - exact);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(
        `${methodNames[method]}(n=${n}) ≈ ${approx.toFixed(4)}   Exact = ${exact.toFixed(4)}   |Err| = ${err.toFixed(4)}`,
        12,
        18
      );
    },
  },

  // 2. Secant -> Tangent Limit (Calc AB / 1)
  {
    id: 'calc-secant-tangent',
    title: 'Secant → Tangent Limit (Derivative)',
    category: 'Calculus (1/2/3)',
    description: 'Visualize the difference quotient Δy/Δx collapsing to the instantaneous derivative f′(x₀).',
    equationLatex: String.raw`f'(x_0) = \lim_{h \to 0} \frac{f(x_0 + h) - f(x_0)}{h}`,
    defaultWidth: 500,
    defaultHeight: 320,
    params: [
      { key: 'x0', label: 'Point x₀', min: -3, max: 3.5, step: 0.1, defaultValue: 1.0 },
      { key: 'h', label: 'Step h', min: 0.02, max: 2.5, step: 0.02, defaultValue: 1.4 },
      { key: 'fnMode', label: 'Function (0–3)', min: 0, max: 3, step: 1, defaultValue: 2 },
    ],
    createState: () => ({ phase: 0 }),
    step: (s, dt) => {
      s.phase += dt * 0.9;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const xMin = -4.5;
      const xMax = 5.5;
      const yMin = -0.5;
      const yMax = 4.2;
      const sx = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
      const sy = (y: number) => h - 20 - ((y - yMin) / (yMax - yMin)) * (h - 46);

      ctx.strokeStyle = 'rgba(148,163,184,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, sy(0));
      ctx.lineTo(w, sy(0));
      ctx.moveTo(sx(0), 20);
      ctx.lineTo(sx(0), h - 10);
      ctx.stroke();

      // Curve
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const x = xMin + (i / 180) * (xMax - xMin);
        const y = evalCalcFn(p.fnMode, x);
        if (i === 0) ctx.moveTo(sx(x), sy(y));
        else ctx.lineTo(sx(x), sy(y));
      }
      ctx.stroke();

      const x0 = p.x0;
      const y0 = evalCalcFn(p.fnMode, x0);
      const effH = Math.max(0.02, p.h * (0.52 + 0.48 * Math.cos(s.phase)));
      const x1 = x0 + effH;
      const y1 = evalCalcFn(p.fnMode, x1);
      const secSlope = (y1 - y0) / effH;
      const tanSlope = evalCalcDeriv(p.fnMode, x0);

      // True tangent line (dashed green)
      ctx.strokeStyle = '#34d399';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx(xMin), sy(y0 + tanSlope * (xMin - x0)));
      ctx.lineTo(sx(xMax), sy(y0 + tanSlope * (xMax - x0)));
      ctx.stroke();
      ctx.setLineDash([]);

      // Secant line (amber)
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx(xMin), sy(y0 + secSlope * (xMin - x0)));
      ctx.lineTo(sx(xMax), sy(y0 + secSlope * (xMax - x0)));
      ctx.stroke();

      // Rise / Run triangle
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx(x0), sy(y0));
      ctx.lineTo(sx(x1), sy(y0));
      ctx.lineTo(sx(x1), sy(y1));
      ctx.stroke();

      // Points
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(sx(x0), sy(y0), 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(sx(x1), sy(y1), 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(
        `h=${effH.toFixed(2)}   Secant Δy/Δx = ${secSlope.toFixed(3)}   Tangent f′(x₀) = ${tanSlope.toFixed(3)}`,
        12,
        18
      );
    },
  },

  // 3. Taylor & Maclaurin Series Convergence (Calc BC / 2)
  {
    id: 'calc-taylor-series',
    title: 'Taylor & Maclaurin Polynomials',
    category: 'Calculus (1/2/3)',
    description: 'Watch degree-N Taylor polynomials approximate sin(x), cos(x), eˣ, and 1/(1−x) around center a.',
    equationLatex: String.raw`P_N(x) = \sum_{n=0}^{N} \frac{f^{(n)}(a)}{n!}(x-a)^n`,
    defaultWidth: 500,
    defaultHeight: 320,
    params: [
      { key: 'degree', label: 'Degree N', min: 1, max: 15, step: 1, defaultValue: 5 },
      { key: 'center', label: 'Center a', min: -2, max: 2, step: 0.25, defaultValue: 0 },
      { key: 'fnMode', label: 'sin / cos / eˣ / 1/(1-x)', min: 0, max: 3, step: 1, defaultValue: 0 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, _s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const xMin = -6.5;
      const xMax = 6.5;
      const yMin = -3.2;
      const yMax = 3.2;
      const sx = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
      const sy = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;

      ctx.strokeStyle = 'rgba(148,163,184,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, sy(0));
      ctx.lineTo(w, sy(0));
      ctx.moveTo(sx(0), 0);
      ctx.lineTo(sx(0), h);
      ctx.stroke();

      const m = Math.round(p.fnMode);
      const a = m === 3 ? Math.min(0.6, p.center) : p.center;
      const N = Math.round(p.degree);

      const exactVal = (x: number) => {
        if (m === 0) return Math.sin(x);
        if (m === 1) return Math.cos(x);
        if (m === 2) return Math.exp(x);
        return Math.abs(1 - x) < 0.05 ? NaN : 1 / (1 - x);
      };

      const derivAtA = (k: number) => {
        if (m === 0) return [Math.sin(a), Math.cos(a), -Math.sin(a), -Math.cos(a)][k % 4];
        if (m === 1) return [Math.cos(a), -Math.sin(a), -Math.cos(a), Math.sin(a)][k % 4];
        if (m === 2) return Math.exp(a);
        // k! / (1-a)^(k+1), so coeff is 1 / (1-a)^(k+1)
        return 1 / Math.pow(1 - a, k + 1);
      };

      const polyVal = (x: number) => {
        let sum = 0;
        let fact = 1;
        let pow = 1;
        const dx = x - a;
        for (let k = 0; k <= N; k++) {
          if (k > 0) {
            fact *= k;
            pow *= dx;
          }
          const coeff = m === 3 ? derivAtA(k) : derivAtA(k) / fact;
          sum += coeff * pow;
        }
        return sum;
      };

      // Exact curve
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 240; i++) {
        const x = xMin + (i / 240) * (xMax - xMin);
        const y = exactVal(x);
        if (!Number.isFinite(y) || Math.abs(y) > 8) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(sx(x), sy(y));
          started = true;
        } else {
          ctx.lineTo(sx(x), sy(y));
        }
      }
      ctx.stroke();

      // Taylor Polynomial P_N(x)
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      started = false;
      for (let i = 0; i <= 240; i++) {
        const x = xMin + (i / 240) * (xMax - xMin);
        const y = polyVal(x);
        if (!Number.isFinite(y) || Math.abs(y) > 8) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(sx(x), sy(y));
          started = true;
        } else {
          ctx.lineTo(sx(x), sy(y));
        }
      }
      ctx.stroke();

      // Center marker
      const fa = exactVal(a);
      if (Number.isFinite(fa)) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(sx(a), sy(fa), 5, 0, Math.PI * 2);
        ctx.fill();
      }

      const names = ['sin(x)', 'cos(x)', 'eˣ', '1/(1−x)'];
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`f(x)=${names[m]}   P_${N}(x) centered at a=${a.toFixed(2)}`, 12, 18);
    },
  },

  // 4. ODE Slope Field & Euler's Method (Calc BC / DiffEq)
  {
    id: 'calc-slope-field',
    title: "ODE Slope Field & Euler's Method",
    category: 'Calculus (1/2/3)',
    description: 'Direction field dy/dx = F(x,y) comparing polygonal Euler steps against exact RK4 solution.',
    equationLatex: String.raw`\frac{dy}{dx} = F(x,y), \quad y_{n+1} = y_n + h\,F(x_n, y_n)`,
    defaultWidth: 500,
    defaultHeight: 330,
    params: [
      { key: 'eqMode', label: 'ODE (0–3)', min: 0, max: 3, step: 1, defaultValue: 0 },
      { key: 'y0', label: 'Initial y(-3)', min: -2.5, max: 3.0, step: 0.25, defaultValue: 0.4 },
      { key: 'stepH', label: 'Euler Step h', min: 0.15, max: 1.5, step: 0.05, defaultValue: 0.65 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, _s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const xMin = -3.5;
      const xMax = 3.5;
      const yMin = -3.2;
      const yMax = 3.2;
      const sx = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
      const sy = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;

      const eq = Math.round(p.eqMode);
      const deriv = (x: number, y: number) => {
        if (eq === 0) return 0.7 * y * (1 - y / 2.4); // logistic
        if (eq === 1) return Math.abs(y) < 0.08 ? 20 : -x / y; // circle
        if (eq === 2) return x - y;
        return Math.sin(x) * Math.cos(y);
      };

      // Slope segments
      const cols = 18;
      const rows = 13;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = 1.3;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wx = xMin + ((c + 0.5) / cols) * (xMax - xMin);
          const wy = yMin + ((r + 0.5) / rows) * (yMax - yMin);
          const m = deriv(wx, wy);
          const ang = Math.atan(m);
          const len = 9;
          const cx = sx(wx);
          const cy = sy(wy);
          const dx = Math.cos(ang) * len;
          const dy = Math.sin(ang) * len;
          ctx.beginPath();
          ctx.moveTo(cx - dx, cy + dy);
          ctx.lineTo(cx + dx, cy - dy);
          ctx.stroke();
        }
      }

      // Exact RK4 curve from x = -3
      let rx = -3;
      let ry = p.y0;
      const rStep = 0.04;
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(sx(rx), sy(ry));
      while (rx < xMax && Math.abs(ry) < 8) {
        const k1 = deriv(rx, ry);
        const k2 = deriv(rx + 0.5 * rStep, ry + 0.5 * rStep * k1);
        const k3 = deriv(rx + 0.5 * rStep, ry + 0.5 * rStep * k2);
        const k4 = deriv(rx + rStep, ry + rStep * k3);
        ry += (rStep / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
        rx += rStep;
        ctx.lineTo(sx(rx), sy(ry));
      }
      ctx.stroke();

      // Euler approximation
      let ex = -3;
      let ey = p.y0;
      const eh = Math.max(0.1, p.stepH);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sx(ex), sy(ey));
      const pts: { x: number; y: number }[] = [{ x: ex, y: ey }];
      while (ex < xMax && Math.abs(ey) < 8) {
        ey += eh * deriv(ex, ey);
        ex += eh;
        pts.push({ x: ex, y: ey });
        ctx.lineTo(sx(ex), sy(ey));
      }
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      for (const pt of pts) {
        ctx.beginPath();
        ctx.arc(sx(pt.x), sy(pt.y), 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      const names = ['y′=0.7y(1−y/2.4)', 'y′=−x/y', 'y′=x−y', 'y′=sin(x)cos(y)'];
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`${names[eq]}   Green: Exact · Amber: Euler (h=${eh.toFixed(2)})`, 12, 18);
    },
  },

  // 5. Calc 3 Vector Field (Divergence & Curl)
  {
    id: 'calc-vector-field-3',
    title: 'Calc 3 Vector Field (Div & Curl)',
    category: 'Calculus (1/2/3)',
    description: '2D vector field F(x,y) with advected tracer particles showing divergence ∇·F and curl ∇×F.',
    equationLatex: String.raw`\nabla\cdot\mathbf{F} = \frac{\partial P}{\partial x}+\frac{\partial Q}{\partial y}, \quad (\nabla\times\mathbf{F})_z = \frac{\partial Q}{\partial x}-\frac{\partial P}{\partial y}`,
    defaultWidth: 500,
    defaultHeight: 330,
    params: [
      { key: 'fieldMode', label: 'Vortex/Source/Saddle/Grad', min: 0, max: 3, step: 1, defaultValue: 0 },
      { key: 'speed', label: 'Flow Speed', min: 0.2, max: 2.5, step: 0.1, defaultValue: 1.0 },
    ],
    createState: () => {
      const particles = Array.from({ length: 65 }, () => ({
        x: (Math.random() - 0.5) * 6,
        y: (Math.random() - 0.5) * 4.4,
        age: Math.random() * 4,
      }));
      return { particles };
    },
    step: (s, dt, p) => {
      const m = Math.round(p.fieldMode);
      const vec = (x: number, y: number) => {
        if (m === 0) return [-y, x]; // pure curl
        if (m === 1) return [x * 0.7, y * 0.7]; // pure source div
        if (m === 2) return [x, -y]; // saddle div=0, curl=0
        return [y, x]; // conservative gradient of xy
      };
      for (const pt of s.particles) {
        const [vx, vy] = vec(pt.x, pt.y);
        pt.x += vx * dt * p.speed * 0.55;
        pt.y += vy * dt * p.speed * 0.55;
        pt.age += dt;
        if (pt.age > 4.5 || Math.abs(pt.x) > 3.5 || Math.abs(pt.y) > 2.5) {
          pt.x = (Math.random() - 0.5) * 5.8;
          pt.y = (Math.random() - 0.5) * 4.2;
          pt.age = 0;
        }
      }
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const xMin = -3.4;
      const xMax = 3.4;
      const yMin = -2.4;
      const yMax = 2.4;
      const sx = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
      const sy = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;
      const m = Math.round(p.fieldMode);
      const vec = (x: number, y: number) => {
        if (m === 0) return [-y, x];
        if (m === 1) return [x * 0.7, y * 0.7];
        if (m === 2) return [x, -y];
        return [y, x];
      };

      const cols = 15;
      const rows = 10;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wx = xMin + ((c + 0.5) / cols) * (xMax - xMin);
          const wy = yMin + ((r + 0.5) / rows) * (yMax - yMin);
          const [vx, vy] = vec(wx, wy);
          const mag = Math.hypot(vx, vy) + 1e-6;
          const len = Math.min(18, 6 + mag * 3.5);
          const px = sx(wx);
          const py = sy(wy);
          const ux = (vx / mag) * len;
          const uy = (-vy / mag) * len;
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(px - ux * 0.4, py - uy * 0.4);
          ctx.lineTo(px + ux * 0.6, py + uy * 0.6);
          ctx.stroke();
        }
      }

      for (const pt of s.particles) {
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.arc(sx(pt.x), sy(pt.y), 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      const info = [
        'F = ⟨−y, x⟩   ∇·F = 0,  (∇×F)_z = +2',
        'F = 0.7⟨x, y⟩   ∇·F = +1.4,  ∇×F = 0',
        'F = ⟨x, −y⟩   ∇·F = 0,  ∇×F = 0 (Saddle)',
        'F = ∇(xy) = ⟨y, x⟩   ∇·F = 0,  ∇×F = 0',
      ];
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(info[m], 12, 18);
    },
  },

  // 6. 3D Solid of Revolution (Disk Method, Calc BC / 2)
  {
    id: 'calc-solid-revolution',
    title: '3D Solid of Revolution (Disks)',
    category: 'Calculus (1/2/3)',
    description: 'Rotate y = f(x) around the x-axis with 3D cylindrical disks & exact disk-method volume.',
    equationLatex: String.raw`V = \pi \int_{0}^{b} [f(x)]^2\,dx`,
    defaultWidth: 500,
    defaultHeight: 330,
    params: [
      { key: 'slices', label: 'Disks n', min: 4, max: 28, step: 1, defaultValue: 12 },
      { key: 'b', label: 'Upper b', min: 1.5, max: 4.5, step: 0.25, defaultValue: 3.5 },
      { key: 'fnMode', label: 'Profile (√x / sin / cone)', min: 0, max: 2, step: 1, defaultValue: 0 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const f = (x: number) => {
        const m = Math.round(p.fnMode);
        if (m === 0) return Math.sqrt(Math.max(0, x)) * 0.72;
        if (m === 1) return 0.75 + 0.5 * Math.sin(x * 1.4);
        return 0.35 * x + 0.2;
      };

      const n = Math.round(p.slices);
      const b = p.b;
      const dx = b / n;
      const startX = 65;
      const endX = w - 65;
      const midY = h * 0.54;
      const scaleX = (endX - startX) / b;
      const scaleR = Math.min(w, h) * 0.21;
      const tilt = 0.34;

      // Axis
      ctx.strokeStyle = 'rgba(148,163,184,0.4)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(30, midY);
      ctx.lineTo(w - 30, midY);
      ctx.stroke();
      ctx.setLineDash([]);

      let volApprox = 0;
      for (let i = 0; i < n; i++) {
        const xm = (i + 0.5) * dx;
        const r = f(xm);
        volApprox += Math.PI * r * r * dx;

        const px0 = startX + i * dx * scaleX;
        const px1 = startX + (i + 1) * dx * scaleX;
        const ry = r * scaleR;
        const rx = Math.max(4, ry * tilt);

        // Cylinder side body
        ctx.fillStyle = `hsla(${195 + (i / n) * 65}, 82%, 58%, 0.26)`;
        ctx.beginPath();
        ctx.ellipse(px0, midY, rx, ry, 0, Math.PI * 0.5, Math.PI * 1.5);
        ctx.lineTo(px1, midY - ry);
        ctx.ellipse(px1, midY, rx, ry, 0, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Front disk cap
        ctx.beginPath();
        ctx.ellipse(px1, midY, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(167, 139, 250, 0.16)';
        ctx.fill();
        ctx.stroke();
      }

      // Highlight rotating radius ray
      const ang = s.t * 1.8;
      const rxEnd = startX + b * scaleX;
      const rEnd = f(b) * scaleR;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rxEnd, midY);
      ctx.lineTo(rxEnd + Math.cos(ang) * rEnd * tilt, midY - Math.sin(ang) * rEnd);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`Disks n=${n}   V ≈ ${volApprox.toFixed(3)} units³`, 12, 18);
    },
  },
];
