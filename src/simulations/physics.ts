import type { SimulationDef } from './types';

export const PHYSICS_SIMULATIONS: SimulationDef[] = [
  // 1. Projectile Motion with Air Drag
  {
    id: 'physics-projectile',
    title: 'Projectile Motion & Drag',
    category: 'Physics: Mechanics',
    description: '2D kinematics with quadratic air resistance, velocity vectors, and real-time trajectory.',
    equationLatex: String.raw`\mathbf{a} = \mathbf{g} - \frac{c_d}{m}|\mathbf{v}|\mathbf{v}`,
    defaultWidth: 500,
    defaultHeight: 330,
    params: [
      { key: 'v0', label: 'Launch Speed', min: 10, max: 60, step: 1, defaultValue: 36, unit: 'm/s' },
      { key: 'angle', label: 'Angle', min: 5, max: 85, step: 1, defaultValue: 50, unit: '°' },
      { key: 'gravity', label: 'Gravity g', min: 1.6, max: 20, step: 0.2, defaultValue: 9.8, unit: 'm/s²' },
      { key: 'drag', label: 'Air Drag', min: 0, max: 0.08, step: 0.002, defaultValue: 0.012 },
    ],
    createState: (p) => {
      const rad = (p.angle * Math.PI) / 180;
      return {
        x: 0,
        y: 0,
        vx: p.v0 * Math.cos(rad),
        vy: p.v0 * Math.sin(rad),
        t: 0,
        maxH: 0,
        trail: [{ x: 0, y: 0 }],
        landed: false,
      };
    },
    step: (s, dt, p) => {
      if (s.landed) {
        s.t += dt;
        if (s.t > 1.2) {
          const rad = (p.angle * Math.PI) / 180;
          s.x = 0;
          s.y = 0;
          s.vx = p.v0 * Math.cos(rad);
          s.vy = p.v0 * Math.sin(rad);
          s.t = 0;
          s.maxH = 0;
          s.trail = [{ x: 0, y: 0 }];
          s.landed = false;
        }
        return;
      }
      const sub = 4;
      const h = dt / sub;
      for (let i = 0; i < sub; i++) {
        const speed = Math.hypot(s.vx, s.vy);
        const ax = -p.drag * speed * s.vx;
        const ay = -p.gravity - p.drag * speed * s.vy;
        s.vx += ax * h;
        s.vy += ay * h;
        s.x += s.vx * h;
        s.y += s.vy * h;
        if (s.y > s.maxH) s.maxH = s.y;
        if (s.y <= 0 && s.vy < 0) {
          s.y = 0;
          s.landed = true;
          s.t = 0;
          break;
        }
      }
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 400) s.trail.shift();
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const pad = 34;
      const groundY = h - pad;
      const scale = Math.min((w - pad * 2) / 150, (h - pad * 2) / 90);

      // Grid
      ctx.strokeStyle = 'rgba(148,163,184,0.12)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= 150; gx += 15) {
        const sx = pad + gx * scale;
        ctx.beginPath();
        ctx.moveTo(sx, 12);
        ctx.lineTo(sx, groundY);
        ctx.stroke();
      }
      for (let gy = 0; gy <= 90; gy += 15) {
        const sy = groundY - gy * scale;
        ctx.beginPath();
        ctx.moveTo(pad, sy);
        ctx.lineTo(w - 12, sy);
        ctx.stroke();
      }

      // Ground
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pad, groundY);
      ctx.lineTo(w - 12, groundY);
      ctx.stroke();

      // Ideal no-drag reference arc (dashed)
      const rad = (p.angle * Math.PI) / 180;
      const vx0 = p.v0 * Math.cos(rad);
      const vy0 = p.v0 * Math.sin(rad);
      ctx.strokeStyle = 'rgba(148,163,184,0.35)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const tFlight = (2 * vy0) / p.gravity;
      for (let i = 0; i <= 50; i++) {
        const tt = (tFlight * i) / 50;
        const px = pad + vx0 * tt * scale;
        const py = groundY - (vy0 * tt - 0.5 * p.gravity * tt * tt) * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Trail
      if (s.trail.length > 1) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        s.trail.forEach((pt: { x: number; y: number }, i: number) => {
          const px = pad + pt.x * scale;
          const py = groundY - pt.y * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      // Ball
      const bx = pad + s.x * scale;
      const by = groundY - s.y * scale;
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();

      // Velocity vector
      if (!s.landed) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + s.vx * 1.4, by - s.vy * 1.4);
        ctx.stroke();
      }

      // HUD
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '11px monospace';
      ctx.fillText(
        `Range: ${s.x.toFixed(1)}m  Apex: ${s.maxH.toFixed(1)}m  |v|: ${Math.hypot(s.vx, s.vy).toFixed(1)}m/s`,
        14,
        20
      );
    },
  },

  // 2. Chaotic Double Pendulum (RK4)
  {
    id: 'physics-double-pendulum',
    title: 'Chaotic Double Pendulum',
    category: 'Physics: Mechanics',
    description: 'Lagrangian mechanics & deterministic chaos solved with 4th-order Runge-Kutta.',
    equationLatex: String.raw`\mathcal{L} = T(\theta_1,\theta_2,\dot{\theta}_1,\dot{\theta}_2) - V(\theta_1,\theta_2)`,
    defaultWidth: 460,
    defaultHeight: 360,
    params: [
      { key: 'm1', label: 'Mass 1', min: 0.5, max: 5, step: 0.1, defaultValue: 2, unit: 'kg' },
      { key: 'm2', label: 'Mass 2', min: 0.5, max: 5, step: 0.1, defaultValue: 1.5, unit: 'kg' },
      { key: 'g', label: 'Gravity', min: 1, max: 20, step: 0.5, defaultValue: 9.8, unit: 'm/s²' },
      { key: 'damping', label: 'Damping', min: 0, max: 0.05, step: 0.002, defaultValue: 0 },
    ],
    createState: () => ({
      a1: Math.PI * 0.72,
      a2: Math.PI * 0.95,
      v1: 0,
      v2: 0,
      trail: [] as { x: number; y: number }[],
    }),
    step: (s, dt, p) => {
      const L1 = 1.0;
      const L2 = 1.0;
      const { m1, m2, g, damping } = p;
      const deriv = (a1: number, a2: number, v1: number, v2: number) => {
        const d = a1 - a2;
        const den1 = (2 * m1 + m2 - m2 * Math.cos(2 * d));
        const acc1 =
          (-g * (2 * m1 + m2) * Math.sin(a1) -
            m2 * g * Math.sin(a1 - 2 * a2) -
            2 * Math.sin(d) * m2 * (v2 * v2 * L2 + v1 * v1 * L1 * Math.cos(d))) /
            (L1 * den1) -
          damping * v1;
        const acc2 =
          (2 *
            Math.sin(d) *
            (v1 * v1 * L1 * (m1 + m2) +
              g * (m1 + m2) * Math.cos(a1) +
              v2 * v2 * L2 * m2 * Math.cos(d))) /
            (L2 * den1) -
          damping * v2;
        return [v1, v2, acc1, acc2];
      };

      const sub = 4;
      const h = Math.min(dt, 0.04) / sub;
      for (let i = 0; i < sub; i++) {
        const k1 = deriv(s.a1, s.a2, s.v1, s.v2);
        const k2 = deriv(s.a1 + 0.5 * h * k1[0], s.a2 + 0.5 * h * k1[1], s.v1 + 0.5 * h * k1[2], s.v2 + 0.5 * h * k1[3]);
        const k3 = deriv(s.a1 + 0.5 * h * k2[0], s.a2 + 0.5 * h * k2[1], s.v1 + 0.5 * h * k2[2], s.v2 + 0.5 * h * k2[3]);
        const k4 = deriv(s.a1 + h * k3[0], s.a2 + h * k3[1], s.v1 + h * k3[2], s.v2 + h * k3[3]);
        s.a1 += (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
        s.a2 += (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
        s.v1 += (h / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
        s.v2 += (h / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]);
      }
      const x2 = Math.sin(s.a1) + Math.sin(s.a2);
      const y2 = Math.cos(s.a1) + Math.cos(s.a2);
      s.trail.push({ x: x2, y: y2 });
      if (s.trail.length > 260) s.trail.shift();
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.42;
      const L = Math.min(w, h) * 0.24;

      // Trail
      if (s.trail.length > 1) {
        for (let i = 1; i < s.trail.length; i++) {
          const alpha = i / s.trail.length;
          ctx.strokeStyle = `rgba(167, 139, 250, ${alpha * 0.85})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx + s.trail[i - 1].x * L, cy + s.trail[i - 1].y * L);
          ctx.lineTo(cx + s.trail[i].x * L, cy + s.trail[i].y * L);
          ctx.stroke();
        }
      }

      const x1 = cx + Math.sin(s.a1) * L;
      const y1 = cy + Math.cos(s.a1) * L;
      const x2 = x1 + Math.sin(s.a2) * L;
      const y2 = y1 + Math.cos(s.a2) * L;

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(x1, y1, 6 + p.m1 * 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(x2, y2, 6 + p.m2 * 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '11px monospace';
      ctx.fillText(`θ₁=${((s.a1 * 180) / Math.PI).toFixed(0)}°  θ₂=${((s.a2 * 180) / Math.PI).toFixed(0)}°`, 12, 20);
    },
  },

  // 3. Driven Damped Harmonic Oscillator
  {
    id: 'physics-spring-damper',
    title: 'Harmonic Spring-Mass-Damper',
    category: 'Physics: Mechanics',
    description: 'Explore resonance, underdamped/overdamped regimes, and live displacement graph.',
    equationLatex: String.raw`m\ddot{x} + c\dot{x} + kx = F_0\cos(\omega t)`,
    defaultWidth: 500,
    defaultHeight: 310,
    params: [
      { key: 'k', label: 'Spring k', min: 1, max: 40, step: 0.5, defaultValue: 14, unit: 'N/m' },
      { key: 'm', label: 'Mass m', min: 0.5, max: 5, step: 0.1, defaultValue: 1.5, unit: 'kg' },
      { key: 'c', label: 'Damping c', min: 0, max: 4, step: 0.05, defaultValue: 0.35 },
      { key: 'drive', label: 'Drive Amp', min: 0, max: 12, step: 0.5, defaultValue: 2.5 },
      { key: 'omega', label: 'Drive ω', min: 0.5, max: 8, step: 0.1, defaultValue: 3.0, unit: 'rad/s' },
    ],
    createState: () => ({ x: 1.6, v: 0, t: 0, history: [] as number[] }),
    step: (s, dt, p) => {
      const sub = 4;
      const h = Math.min(dt, 0.05) / sub;
      for (let i = 0; i < sub; i++) {
        const a = (p.drive * Math.cos(p.omega * s.t) - p.c * s.v - p.k * s.x) / p.m;
        s.v += a * h;
        s.x += s.v * h;
        s.t += h;
      }
      s.history.push(s.x);
      if (s.history.length > 260) s.history.shift();
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      // Left: Spring & Mass visual
      const springY = h * 0.28;
      const anchorX = 36;
      const eqX = w * 0.5;
      const massX = Math.max(anchorX + 50, Math.min(w - 50, eqX + s.x * 48));

      // Wall
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(anchorX, springY - 28);
      ctx.lineTo(anchorX, springY + 28);
      ctx.stroke();

      // Coil spring
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(anchorX, springY);
      const coils = 14;
      const span = massX - 24 - anchorX;
      for (let i = 1; i < coils; i++) {
        const px = anchorX + (span * i) / coils;
        const py = springY + (i % 2 === 0 ? -12 : 12);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(massX - 24, springY);
      ctx.stroke();

      // Mass block
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(massX - 24, springY - 22, 48, 44);
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(massX - 24, springY - 22, 48, 44);
      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(`${p.m}kg`, massX - 16, springY + 4);

      // Oscilloscope x(t)
      const gTop = h * 0.54;
      const gHeight = h * 0.38;
      const gMid = gTop + gHeight / 2;
      ctx.strokeStyle = 'rgba(148,163,184,0.2)';
      ctx.beginPath();
      ctx.moveTo(20, gMid);
      ctx.lineTo(w - 20, gMid);
      ctx.stroke();

      if (s.history.length > 1) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.beginPath();
        s.history.forEach((val: number, i: number) => {
          const px = 20 + ((w - 40) * i) / 260;
          const py = gMid - Math.max(-2.6, Math.min(2.6, val)) * (gHeight / 5.4);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      const w0 = Math.sqrt(p.k / p.m);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '11px monospace';
      ctx.fillText(`ω₀=${w0.toFixed(2)} rad/s   x=${s.x.toFixed(2)}m   v=${s.v.toFixed(2)}m/s`, 16, 20);
    },
  },

  // 4. 2D Electric Field & Test Charge
  {
    id: 'physics-electric-field',
    title: 'Electric Field & Test Charge',
    category: 'Physics: E&M & Waves',
    description: 'Dipole / quadrupole vector field visualization with a live moving test charge.',
    equationLatex: String.raw`\mathbf{E}(\mathbf{r}) = \sum_i \frac{k q_i (\mathbf{r}-\mathbf{r}_i)}{|\mathbf{r}-\mathbf{r}_i|^3}`,
    defaultWidth: 480,
    defaultHeight: 330,
    params: [
      { key: 'q1', label: 'Charge 1', min: -5, max: 5, step: 0.5, defaultValue: 3, unit: 'μC' },
      { key: 'q2', label: 'Charge 2', min: -5, max: 5, step: 0.5, defaultValue: -3, unit: 'μC' },
      { key: 'sep', label: 'Separation', min: 0.2, max: 0.7, step: 0.05, defaultValue: 0.42 },
    ],
    createState: () => ({
      tx: 0.5,
      ty: 0.22,
      vx: 0.24,
      vy: 0.05,
      trail: [] as { x: number; y: number }[],
    }),
    step: (s, dt, p) => {
      const c1 = { x: 0.5 - p.sep / 2, y: 0.5, q: p.q1 };
      const c2 = { x: 0.5 + p.sep / 2, y: 0.5, q: p.q2 };
      const charges = [c1, c2];

      const sub = 4;
      const h = Math.min(dt, 0.04) / sub;
      for (let i = 0; i < sub; i++) {
        let ex = 0;
        let ey = 0;
        for (const c of charges) {
          const dx = s.tx - c.x;
          const dy = s.ty - c.y;
          const r2 = dx * dx + dy * dy + 0.004;
          const r = Math.sqrt(r2);
          ex += (0.012 * c.q * dx) / (r2 * r);
          ey += (0.012 * c.q * dy) / (r2 * r);
        }
        s.vx += ex * h;
        s.vy += ey * h;
        s.tx += s.vx * h;
        s.ty += s.vy * h;

        if (s.tx < 0.03 || s.tx > 0.97 || s.ty < 0.03 || s.ty > 0.97) {
          s.tx = 0.5;
          s.ty = 0.22;
          s.vx = 0.24;
          s.vy = 0.05;
          s.trail = [];
          break;
        }
      }
      s.trail.push({ x: s.tx, y: s.ty });
      if (s.trail.length > 220) s.trail.shift();
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const charges = [
        { x: (0.5 - p.sep / 2) * w, y: 0.5 * h, q: p.q1 },
        { x: (0.5 + p.sep / 2) * w, y: 0.5 * h, q: p.q2 },
      ];

      // Vector grid
      const cols = 18;
      const rows = 12;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const gx = ((c + 0.5) / cols) * w;
          const gy = ((r + 0.5) / rows) * h;
          let ex = 0;
          let ey = 0;
          for (const ch of charges) {
            const dx = gx - ch.x;
            const dy = gy - ch.y;
            const d2 = dx * dx + dy * dy + 220;
            const d = Math.sqrt(d2);
            ex += (ch.q * dx) / (d2 * d);
            ey += (ch.q * dy) / (d2 * d);
          }
          const mag = Math.hypot(ex, ey);
          if (mag < 1e-9) continue;
          const len = Math.min(16, Math.max(5, Math.log1p(mag * 40000) * 3.5));
          const ux = (ex / mag) * len;
          const uy = (ey / mag) * len;
          const alpha = Math.min(0.85, 0.2 + Math.log1p(mag * 30000) * 0.25);
          ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(gx - ux * 0.5, gy - uy * 0.5);
          ctx.lineTo(gx + ux * 0.5, gy + uy * 0.5);
          ctx.stroke();
        }
      }

      // Test charge trail
      if (s.trail.length > 1) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        s.trail.forEach((pt: { x: number; y: number }, i: number) => {
          if (i === 0) ctx.moveTo(pt.x * w, pt.y * h);
          else ctx.lineTo(pt.x * w, pt.y * h);
        });
        ctx.stroke();
      }

      // Test charge
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(s.tx * w, s.ty * h, 5, 0, Math.PI * 2);
      ctx.fill();

      // Source charges
      for (const ch of charges) {
        ctx.fillStyle = ch.q >= 0 ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(ch.x, ch.y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ch.q >= 0 ? '+' : '−', ch.x, ch.y);
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    },
  },

  // 5. Double-Slit Wave Interference
  {
    id: 'physics-double-slit',
    title: 'Double-Slit Wave Interference',
    category: 'Physics: E&M & Waves',
    description: 'Coherent two-source wave superposition with live diffraction intensity profile.',
    equationLatex: String.raw`I(\theta) = I_0 \cos^2\left(\frac{\pi d \sin\theta}{\lambda}\right)`,
    defaultWidth: 500,
    defaultHeight: 320,
    params: [
      { key: 'wavelength', label: 'Wavelength λ', min: 14, max: 52, step: 1, defaultValue: 26, unit: 'px' },
      { key: 'slitSep', label: 'Slit Sep d', min: 24, max: 140, step: 2, defaultValue: 74, unit: 'px' },
      { key: 'freq', label: 'Frequency', min: 1, max: 8, step: 0.2, defaultValue: 3.5, unit: 'Hz' },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, s, p) => {
      const tankW = Math.floor(w * 0.78);
      const step = 4;
      const k = (2 * Math.PI) / p.wavelength;
      const omega = 2 * Math.PI * p.freq;
      const s1y = h / 2 - p.slitSep / 2;
      const s2y = h / 2 + p.slitSep / 2;

      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < tankW; x += step) {
          const r1 = Math.hypot(x - 16, y - s1y) + 1;
          const r2 = Math.hypot(x - 16, y - s2y) + 1;
          const amp =
            (Math.sin(k * r1 - omega * s.t) / Math.sqrt(r1 * 0.08 + 1) +
              Math.sin(k * r2 - omega * s.t) / Math.sqrt(r2 * 0.08 + 1)) *
            0.5;
          const norm = Math.max(-1, Math.min(1, amp * 1.4));
          const r = norm > 0 ? Math.floor(norm * 56) : 12;
          const g = norm > 0 ? Math.floor(norm * 189) : Math.floor(-norm * 65);
          const b = norm > 0 ? Math.floor(norm * 248) : Math.floor(-norm * 180 + 28);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(x, y, step, step);
        }
      }

      // Slit barrier
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(14, 0, 4, Math.max(0, s1y - 5));
      ctx.fillRect(14, s1y + 5, 4, Math.max(0, s2y - s1y - 10));
      ctx.fillRect(14, s2y + 5, 4, Math.max(0, h - s2y - 5));

      // Intensity screen panel on right
      ctx.fillStyle = '#090d16';
      ctx.fillRect(tankW, 0, w - tankW, h);
      ctx.strokeStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(tankW, 0);
      ctx.lineTo(tankW, h);
      ctx.stroke();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let y = 0; y < h; y += 2) {
        const r1 = Math.hypot(tankW - 16, y - s1y);
        const r2 = Math.hypot(tankW - 16, y - s2y);
        const phaseDiff = k * (r1 - r2);
        const intensity = Math.cos(phaseDiff / 2) ** 2;
        const px = tankW + 8 + intensity * (w - tankW - 18);
        if (y === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      ctx.stroke();

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px monospace';
      ctx.fillText('I(y)', tankW + 10, 16);
    },
  },

  // 6. 1D Quantum Wavepacket & Tunneling (Time-Dependent Schrödinger Equation)
  {
    id: 'physics-quantum-tunneling',
    title: 'Quantum Tunneling (TDSE)',
    category: 'Physics: Quantum',
    description: 'Real-time 1D Schrödinger wavepacket hitting a potential barrier V(x) with tunneling & reflection.',
    equationLatex: String.raw`i\hbar\frac{\partial \psi}{\partial t} = -\frac{\hbar^2}{2m}\frac{\partial^2 \psi}{\partial x^2} + V(x)\psi`,
    defaultWidth: 540,
    defaultHeight: 340,
    params: [
      { key: 'k0', label: 'Momentum k₀', min: 1.5, max: 7.0, step: 0.2, defaultValue: 4.2 },
      { key: 'barrierV', label: 'Barrier V₀', min: 0, max: 18, step: 0.5, defaultValue: 9.0 },
      { key: 'barrierW', label: 'Barrier Width', min: 4, max: 28, step: 1, defaultValue: 12 },
    ],
    createState: (p) => {
      const N = 220;
      const re = new Float64Array(N);
      const im = new Float64Array(N);
      const x0 = 56;
      const sigma = 12;
      let norm = 0;
      for (let i = 1; i < N - 1; i++) {
        const dx = i - x0;
        const env = Math.exp(-(dx * dx) / (2 * sigma * sigma));
        re[i] = env * Math.cos(p.k0 * 0.22 * dx);
        im[i] = env * Math.sin(p.k0 * 0.22 * dx);
        norm += re[i] * re[i] + im[i] * im[i];
      }
      const inv = 1 / Math.sqrt(norm);
      for (let i = 0; i < N; i++) {
        re[i] *= inv;
        im[i] *= inv;
      }
      return { N, re, im, t: 0 };
    },
    step: (s, dt, p) => {
      // Staggered leapfrog (Visscher scheme) — unconditionally norm-preserving for small dt
      const N = s.N;
      const { re, im } = s;
      const bStart = Math.floor(N * 0.52);
      const bEnd = Math.min(N - 5, bStart + Math.round(p.barrierW));
      const vScale = p.barrierV * 0.008;
      const steps = 16;
      const h = Math.min(dt, 0.04) * 3.8;
      const c = 0.22;

      for (let st = 0; st < steps; st++) {
        for (let i = 1; i < N - 1; i++) {
          const V = i >= bStart && i <= bEnd ? vScale : 0;
          im[i] += h * (c * (re[i + 1] - 2 * re[i] + re[i - 1]) - V * re[i]);
        }
        for (let i = 1; i < N - 1; i++) {
          const V = i >= bStart && i <= bEnd ? vScale : 0;
          re[i] -= h * (c * (im[i + 1] - 2 * im[i] + im[i - 1]) - V * im[i]);
        }
      }
      s.t += dt;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const N = s.N;
      const baseY = h - 42;
      const dx = w / N;

      // Barrier
      const bStart = Math.floor(N * 0.52);
      const bEnd = Math.min(N - 5, bStart + Math.round(p.barrierW));
      const bHeight = (p.barrierV / 18) * (h * 0.58);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
      ctx.fillRect(bStart * dx, baseY - bHeight, (bEnd - bStart) * dx, bHeight);
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bStart * dx, baseY - bHeight, (bEnd - bStart) * dx, bHeight);

      // Baseline
      ctx.strokeStyle = 'rgba(148,163,184,0.25)';
      ctx.beginPath();
      ctx.moveTo(0, baseY);
      ctx.lineTo(w, baseY);
      ctx.stroke();

      // Re(psi)
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const py = baseY - 60 - s.re[i] * 260;
        if (i === 0) ctx.moveTo(i * dx, py);
        else ctx.lineTo(i * dx, py);
      }
      ctx.stroke();

      // |psi|^2 probability density
      let probLeft = 0;
      let probRight = 0;
      ctx.beginPath();
      ctx.moveTo(0, baseY);
      for (let i = 0; i < N; i++) {
        const prob = s.re[i] * s.re[i] + s.im[i] * s.im[i];
        if (i < bStart) probLeft += prob;
        else if (i > bEnd) probRight += prob;
        const py = baseY - prob * 2200;
        ctx.lineTo(i * dx, py);
      }
      ctx.lineTo(w, baseY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // HUD
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(
        `Reflected: ${(probLeft * 100).toFixed(1)}%   Tunneled: ${(probRight * 100).toFixed(1)}%   t=${s.t.toFixed(1)}`,
        12,
        20
      );
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('— |ψ(x,t)|²', 12, h - 14);
      ctx.fillStyle = '#a78bfa';
      ctx.fillText('— Re(ψ)', 105, h - 14);
      ctx.fillStyle = '#fb7185';
      ctx.fillText('■ Barrier V(x)', 178, h - 14);
    },
  },

  // 7. Particle in a 1D Box Superposition
  {
    id: 'physics-quantum-box',
    title: 'Particle in a Box (Superposition)',
    category: 'Physics: Quantum',
    description: 'Quantum superposition of infinite-well eigenstates ψ₁, ψ₂, ψ₃ evolving in time.',
    equationLatex: String.raw`\Psi(x,t) = \sum_{n=1}^{3} c_n \sqrt{\frac{2}{L}}\sin\left(\frac{n\pi x}{L}\right)e^{-iE_n t/\hbar}`,
    defaultWidth: 500,
    defaultHeight: 310,
    params: [
      { key: 'c1', label: 'c₁ (n=1)', min: 0, max: 1, step: 0.05, defaultValue: 0.7 },
      { key: 'c2', label: 'c₂ (n=2)', min: 0, max: 1, step: 0.05, defaultValue: 0.7 },
      { key: 'c3', label: 'c₃ (n=3)', min: 0, max: 1, step: 0.05, defaultValue: 0.25 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt * 1.4;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const pad = 42;
      const boxW = w - pad * 2;
      const baseY = h - 38;

      // Infinite walls
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pad, 24);
      ctx.lineTo(pad, baseY);
      ctx.lineTo(pad + boxW, baseY);
      ctx.lineTo(pad + boxW, 24);
      ctx.stroke();

      const norm = Math.hypot(p.c1, p.c2, p.c3) || 1;
      const cs = [p.c1 / norm, p.c2 / norm, p.c3 / norm];

      let expX = 0;
      const samples = 180;
      ctx.beginPath();
      ctx.moveTo(pad, baseY);
      for (let i = 0; i <= samples; i++) {
        const u = i / samples; // 0..1
        let re = 0;
        let im = 0;
        for (let n = 1; n <= 3; n++) {
          const spatial = Math.sqrt(2) * Math.sin(n * Math.PI * u);
          const E = n * n;
          re += cs[n - 1] * spatial * Math.cos(-E * s.t);
          im += cs[n - 1] * spatial * Math.sin(-E * s.t);
        }
        const prob = re * re + im * im;
        expX += u * prob * (1 / samples);
        const px = pad + u * boxW;
        const py = baseY - prob * (h * 0.24);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(pad + boxW, baseY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(52, 211, 153, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Expectation value <x>
      const exPx = pad + expX * boxW;
      ctx.strokeStyle = '#fbbf24';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(exPx, 28);
      ctx.lineTo(exPx, baseY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`⟨x⟩/L = ${expX.toFixed(3)}   E₁:E₂:E₃ = 1:4:9`, pad + 8, 22);
    },
  },

  // 8. Inclined Plane, Friction & Free-Body Diagram (Mechanics)
  {
    id: 'physics-inclined-plane',
    title: 'Inclined Plane, Friction & FBD',
    category: 'Physics: Mechanics',
    description: 'Live Free-Body Diagram (mg, Normal N, Friction f) with static breakaway μₛ vs kinetic μₖ sliding.',
    equationLatex: String.raw`a = g(\sin\theta - \mu_k\cos\theta), \quad f_{\max} = \mu_s N = \mu_s mg\cos\theta`,
    defaultWidth: 510,
    defaultHeight: 330,
    params: [
      { key: 'angle', label: 'Slope θ', min: 5, max: 60, step: 1, defaultValue: 28, unit: '°' },
      { key: 'muS', label: 'Static μₛ', min: 0.05, max: 0.9, step: 0.05, defaultValue: 0.45 },
      { key: 'muK', label: 'Kinetic μₖ', min: 0.02, max: 0.8, step: 0.05, defaultValue: 0.25 },
      { key: 'mass', label: 'Mass m', min: 1, max: 15, step: 0.5, defaultValue: 5, unit: 'kg' },
    ],
    createState: () => ({ s: 0.15, v: 0, a: 0, wait: 0 }),
    step: (st, dt, p) => {
      const g = 9.81;
      const rad = (p.angle * Math.PI) / 180;
      const sinT = Math.sin(rad);
      const cosT = Math.cos(rad);
      const willSlide = st.v > 0.01 || Math.tan(rad) > p.muS;
      if (willSlide) {
        st.a = Math.max(0, g * (sinT - p.muK * cosT));
        st.v += st.a * dt;
        st.s += st.v * dt * 0.18;
        if (st.s > 0.88) {
          st.wait += dt;
          st.s = 0.88;
          st.v = 0;
          if (st.wait > 0.9) {
            st.s = 0.15;
            st.v = 0;
            st.wait = 0;
          }
        }
      } else {
        st.a = 0;
        st.v = 0;
      }
    },
    draw: (ctx, w, h, st, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const rad = (p.angle * Math.PI) / 180;
      const baseW = w * 0.72;
      const x0 = 60;
      const y0 = h - 38;
      const maxH = h - 92;
      const rampH = Math.min(maxH, baseW * Math.tan(rad));
      const effBase = rampH / Math.tan(rad);
      const xTop = x0;
      const yTop = y0 - rampH;
      const xBot = x0 + effBase;

      // Ramp triangle
      ctx.fillStyle = 'rgba(51, 65, 85, 0.45)';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(xTop, yTop);
      ctx.lineTo(xBot, y0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Block center along hypotenuse
      const hyp = Math.hypot(xBot - xTop, y0 - yTop);
      const ux = (xBot - xTop) / hyp;
      const uy = (y0 - yTop) / hyp;
      const nx = uy; // outward normal x (up-right)
      const ny = -ux; // outward normal y
      const bx = xTop + ux * (st.s * hyp) + nx * 16;
      const by = yTop + uy * (st.s * hyp) + ny * 16;

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(rad);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-18, -14, 36, 28);
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-18, -14, 36, 28);
      ctx.restore();

      const drawVec = (dx: number, dy: number, col: string, lbl: string) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + dx, by + dy);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 11px monospace';
        ctx.fillText(lbl, bx + dx + 4, by + dy);
      };

      const scale = 3.2 * Math.sqrt(p.mass);
      const mg = 9.81 * scale;
      const N = mg * Math.cos(rad);
      const f = st.v > 0.01 ? p.muK * N : Math.min(p.muS * N, mg * Math.sin(rad));

      drawVec(0, mg, '#fb7185', 'mg');
      drawVec(nx * N, ny * N, '#38bdf8', 'N');
      drawVec(-ux * f, -uy * f, '#34d399', 'f');

      const sliding = st.v > 0.01 || Math.tan(rad) > p.muS;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(
        `${sliding ? 'SLIDING (μₖ)' : 'STATIC HOLD (μₛ)'}   a=${st.a.toFixed(2)} m/s²   v=${st.v.toFixed(2)} m/s`,
        12,
        18
      );
    },
  },

  // 9. 1D Elastic & Inelastic Collisions (Momentum & Energy Conservation)
  {
    id: 'physics-collisions',
    title: '1D Collisions & Momentum',
    category: 'Physics: Mechanics',
    description: 'Elastic (e=1) to perfectly inelastic (e=0) collisions with live momentum & kinetic energy bars.',
    equationLatex: String.raw`m_1v_1 + m_2v_2 = m_1v_1' + m_2v_2', \quad e = \frac{v_2'-v_1'}{v_1-v_2}`,
    defaultWidth: 510,
    defaultHeight: 320,
    params: [
      { key: 'm1', label: 'Mass 1', min: 1, max: 10, step: 0.5, defaultValue: 4, unit: 'kg' },
      { key: 'v1', label: 'Init v₁', min: -4, max: 6, step: 0.5, defaultValue: 3.5, unit: 'm/s' },
      { key: 'm2', label: 'Mass 2', min: 1, max: 10, step: 0.5, defaultValue: 2, unit: 'kg' },
      { key: 'v2', label: 'Init v₂', min: -6, max: 4, step: 0.5, defaultValue: -1.5, unit: 'm/s' },
      { key: 'e', label: 'Restitution e', min: 0, max: 1, step: 0.05, defaultValue: 1.0 },
    ],
    createState: (p) => ({ x1: 0.22, x2: 0.72, v1: p.v1, v2: p.v2, collided: false }),
    step: (s, dt, p) => {
      s.x1 += s.v1 * dt * 0.09;
      s.x2 += s.v2 * dt * 0.09;
      if (s.x2 - s.x1 < 0.1 && s.v1 > s.v2) {
        const u1 = s.v1;
        const u2 = s.v2;
        const m1 = p.m1;
        const m2 = p.m2;
        s.v1 = (m1 * u1 + m2 * u2 - m2 * p.e * (u1 - u2)) / (m1 + m2);
        s.v2 = (m1 * u1 + m2 * u2 + m1 * p.e * (u1 - u2)) / (m1 + m2);
        s.collided = true;
      }
      if (s.x1 < 0.05) {
        s.x1 = 0.05;
        s.v1 = Math.abs(s.v1);
      }
      if (s.x2 > 0.95) {
        s.x2 = 0.95;
        s.v2 = -Math.abs(s.v2);
      }
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const trackY = h * 0.58;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(20, trackY + 26);
      ctx.lineTo(w - 20, trackY + 26);
      ctx.stroke();

      const drawBlock = (xFrac: number, m: number, v: number, col: string, lbl: string) => {
        const bw = 34 + m * 2.5;
        const bh = 34 + m * 1.8;
        const px = 20 + xFrac * (w - 40);
        const py = trackY + 26 - bh;
        ctx.fillStyle = col;
        ctx.fillRect(px - bw / 2, py, bw, bh);
        ctx.fillStyle = '#090d16';
        ctx.font = 'bold 11px monospace';
        ctx.fillText(`${lbl}:${m}kg`, px - bw / 2 + 4, py + bh / 2 + 4);

        // Velocity vector
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py - 10);
        ctx.lineTo(px + v * 14, py - 10);
        ctx.stroke();
        ctx.fillStyle = '#fde68a';
        ctx.fillText(`${v.toFixed(1)}`, px - 10, py - 16);
      };

      drawBlock(s.x1, p.m1, s.v1, '#38bdf8', 'm₁');
      drawBlock(s.x2, p.m2, s.v2, '#f472b6', 'm₂');

      const pTot = p.m1 * s.v1 + p.m2 * s.v2;
      const kTot = 0.5 * p.m1 * s.v1 * s.v1 + 0.5 * p.m2 * s.v2 * s.v2;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`p_tot = ${pTot.toFixed(2)} kg·m/s   KE_tot = ${kTot.toFixed(2)} J   e = ${p.e}`, 12, 18);
    },
  },

  // 10. Orbital Mechanics & Kepler's Laws
  {
    id: 'physics-orbital-kepler',
    title: "Orbital Mechanics & Kepler's Laws",
    category: 'Physics: Mechanics',
    description: 'Elliptical & hyperbolic gravitational orbits with swept equal-area sectors and velocity vector.',
    equationLatex: String.raw`\mathbf{F} = -\frac{GMm}{r^2}\hat{r}, \quad \frac{dA}{dt} = \frac{L}{2m} = \text{const}`,
    defaultWidth: 480,
    defaultHeight: 330,
    params: [
      { key: 'vTan', label: 'Init Speed', min: 0.45, max: 1.45, step: 0.05, defaultValue: 0.85 },
      { key: 'starM', label: 'Central GM', min: 0.5, max: 2.0, step: 0.1, defaultValue: 1.0 },
    ],
    createState: (p) => ({
      x: 1.0,
      y: 0,
      vx: 0,
      vy: p.vTan,
      trail: [{ x: 1.0, y: 0 }],
    }),
    step: (s, dt, p) => {
      const sub = 6;
      const h = (Math.min(dt, 0.04) * 1.4) / sub;
      for (let i = 0; i < sub; i++) {
        const r2 = s.x * s.x + s.y * s.y + 0.002;
        const r = Math.sqrt(r2);
        const f = -p.starM / (r2 * r);
        s.vx += f * s.x * h;
        s.vy += f * s.y * h;
        s.x += s.vx * h;
        s.y += s.vy * h;
      }
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 260) s.trail.shift();
      if (Math.hypot(s.x, s.y) > 4.5) {
        s.x = 1.0;
        s.y = 0;
        s.vx = 0;
        s.vy = p.vTan;
        s.trail = [{ x: 1, y: 0 }];
      }
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.56;
      const cy = h * 0.52;
      const scale = Math.min(w, h) * 0.28;

      // Swept area wedge over recent 14 points (Kepler 2nd law)
      if (s.trail.length > 16) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let i = s.trail.length - 15; i < s.trail.length; i++) {
          ctx.lineTo(cx + s.trail[i].x * scale, cy - s.trail[i].y * scale);
        }
        ctx.closePath();
        ctx.fill();
      }

      // Orbit path
      if (s.trail.length > 1) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        s.trail.forEach((pt: { x: number; y: number }, i: number) => {
          const px = cx + pt.x * scale;
          const py = cy - pt.y * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      // Star
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fill();

      // Planet
      const px = cx + s.x * scale;
      const py = cy - s.y * scale;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();

      // Velocity vector
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + s.vx * 32, py - s.vy * 32);
      ctx.stroke();

      const r = Math.hypot(s.x, s.y);
      const spd = Math.hypot(s.vx, s.vy);
      const E = 0.5 * spd * spd - p.starM / r;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`r=${r.toFixed(2)} AU   v=${spd.toFixed(2)}   E=${E.toFixed(2)} (${E < 0 ? 'Bound' : 'Escape'})`, 12, 18);
    },
  },

  // 11. Lorentz Force & Cyclotron / E×B Drift (E&M)
  {
    id: 'physics-lorentz-force',
    title: 'Lorentz Force & Cyclotron (q(E + v×B))',
    category: 'Physics: E&M & Waves',
    description: 'Charged particle spiraling in a magnetic field B with optional crossed electric field E×B drift.',
    equationLatex: String.raw`\mathbf{F} = q(\mathbf{E} + \mathbf{v}\times\mathbf{B}), \quad r_c = \frac{mv}{|q|B}`,
    defaultWidth: 500,
    defaultHeight: 330,
    params: [
      { key: 'B', label: 'B_z Field', min: -4, max: 4, step: 0.25, defaultValue: 2.0, unit: 'T' },
      { key: 'E', label: 'E_y Field', min: -3, max: 3, step: 0.25, defaultValue: 0.5, unit: 'V/m' },
      { key: 'v0', label: 'Speed v₀', min: 0.5, max: 5, step: 0.25, defaultValue: 2.5 },
      { key: 'q', label: 'Charge q', min: -2, max: 2, step: 0.5, defaultValue: 1.0 },
    ],
    createState: (p) => ({ x: 0.35, y: 0.5, vx: p.v0, vy: 0, trail: [] as { x: number; y: number }[] }),
    step: (s, dt, p) => {
      const sub = 6;
      const h = (Math.min(dt, 0.04) * 0.25) / sub;
      for (let i = 0; i < sub; i++) {
        // F = q(E_y j + v x B_z k) => ax = q * vy * B, ay = q * (E - vx * B)
        const ax = p.q * s.vy * p.B * 3.2;
        const ay = p.q * (p.E * 1.4 - s.vx * p.B * 3.2);
        s.vx += ax * h;
        s.vy += ay * h;
        s.x += s.vx * h * 0.35;
        s.y -= s.vy * h * 0.35;
      }
      if (s.x < 0.04 || s.x > 0.96 || s.y < 0.06 || s.y > 0.94) {
        s.x = 0.35;
        s.y = 0.5;
        s.vx = p.v0;
        s.vy = 0;
        s.trail = [];
      }
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 260) s.trail.shift();
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      // Draw B-field symbols (⊗ into page / ⊙ out of page)
      ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
      ctx.font = '13px monospace';
      const sym = p.B >= 0 ? '⊗' : '⊙';
      if (Math.abs(p.B) > 0.1) {
        for (let gy = 38; gy < h - 16; gy += 42) {
          for (let gx = 24; gx < w - 16; gx += 46) {
            ctx.fillText(sym, gx, gy);
          }
        }
      }

      // E-field arrows if E != 0
      if (Math.abs(p.E) > 0.1) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.lineWidth = 1.5;
        const dir = p.E > 0 ? -1 : 1;
        for (let gx = 40; gx < w; gx += 90) {
          ctx.beginPath();
          ctx.moveTo(gx, h * 0.5 - dir * 35);
          ctx.lineTo(gx, h * 0.5 + dir * 35);
          ctx.stroke();
        }
      }

      // Trail
      if (s.trail.length > 1) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        s.trail.forEach((pt: { x: number; y: number }, i: number) => {
          if (i === 0) ctx.moveTo(pt.x * w, pt.y * h);
          else ctx.lineTo(pt.x * w, pt.y * h);
        });
        ctx.stroke();
      }

      const px = s.x * w;
      const py = s.y * h;
      ctx.fillStyle = p.q >= 0 ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();

      // Velocity vector
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + s.vx * 11, py - s.vy * 11);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`B=${p.B}T (${sym})   E=${p.E}V/m   q=${p.q}   |v|=${Math.hypot(s.vx, s.vy).toFixed(2)}`, 12, 18);
    },
  },

  // 12. Driven RLC AC Circuit & Phasor Diagram (E&M)
  {
    id: 'physics-rlc-circuit',
    title: 'RLC AC Circuit & Phasor Diagram',
    category: 'Physics: E&M & Waves',
    description: 'Live voltage/current waveforms, impedance Z, phase angle φ, and rotating V_R / V_L / V_C phasors.',
    equationLatex: String.raw`Z = \sqrt{R^2 + (X_L - X_C)^2}, \quad \omega_0 = \frac{1}{\sqrt{LC}}`,
    defaultWidth: 520,
    defaultHeight: 330,
    params: [
      { key: 'R', label: 'Resistance R', min: 5, max: 100, step: 5, defaultValue: 25, unit: 'Ω' },
      { key: 'L', label: 'Inductance L', min: 0.1, max: 2.0, step: 0.1, defaultValue: 0.6, unit: 'H' },
      { key: 'C', label: 'Capacitance C', min: 0.02, max: 0.5, step: 0.02, defaultValue: 0.12, unit: 'F' },
      { key: 'omega', label: 'Drive ω', min: 1, max: 10, step: 0.2, defaultValue: 4.0, unit: 'rad/s' },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const xl = p.omega * p.L * 10;
      const xc = 10 / (p.omega * p.C);
      const xNet = xl - xc;
      const Z = Math.hypot(p.R, xNet);
      const phi = Math.atan2(xNet, p.R);
      const Imax = 100 / Math.max(1, Z);

      // Left: Rotating Phasors
      const pcx = w * 0.23;
      const pcy = h * 0.56;
      const pr = Math.min(w * 0.17, h * 0.3);

      ctx.strokeStyle = 'rgba(148,163,184,0.22)';
      ctx.beginPath();
      ctx.arc(pcx, pcy, pr, 0, Math.PI * 2);
      ctx.stroke();

      const ang = p.omega * s.t;
      const pScale = pr / 100;
      const vr = Imax * p.R * pScale;
      const vl = Imax * xl * pScale;
      const vc = Imax * xc * pScale;

      const drawPhasor = (len: number, theta: number, col: string, lbl: string) => {
        const px = pcx + Math.cos(theta) * len;
        const py = pcy - Math.sin(theta) * len;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(pcx, pcy);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 10px monospace';
        ctx.fillText(lbl, px + 3, py);
      };

      drawPhasor(vr, ang, '#34d399', 'V_R');
      drawPhasor(Math.min(pr * 1.15, vl), ang + Math.PI / 2, '#38bdf8', 'V_L');
      drawPhasor(Math.min(pr * 1.15, vc), ang - Math.PI / 2, '#f472b6', 'V_C');
      drawPhasor(100 * pScale, ang + phi, '#fbbf24', 'V_src');

      // Right: V(t) and I(t) waveforms
      const gx = w * 0.46;
      const gw = w - gx - 16;
      const gMid = h * 0.56;
      ctx.strokeStyle = 'rgba(148,163,184,0.2)';
      ctx.beginPath();
      ctx.moveTo(gx, gMid);
      ctx.lineTo(gx + gw, gMid);
      ctx.stroke();

      const plotWave = (amp: number, phaseShift: number, col: string) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i <= 140; i++) {
          const u = i / 140;
          const px = gx + u * gw;
          const py = gMid - amp * Math.sin(p.omega * (s.t - u * 2.2) + phaseShift);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      };
      plotWave(h * 0.27, phi, '#fbbf24');
      plotWave(Math.min(h * 0.27, Imax * 16), 0, '#34d399');

      const w0 = 1 / Math.sqrt(p.L * p.C);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(
        `Z=${Z.toFixed(1)}Ω   I_max=${Imax.toFixed(2)}A   φ=${((phi * 180) / Math.PI).toFixed(0)}°   ω₀=${w0.toFixed(2)}`,
        12,
        18
      );
    },
  },

  // 13. Faraday's & Lenz's Law Electromagnetic Induction (E&M)
  {
    id: 'physics-faraday-induction',
    title: "Faraday's Law & Lenz Induction",
    category: 'Physics: E&M & Waves',
    description: 'Oscillating magnet through a coil generating EMF E = −N dΦ_B/dt with live flux & voltage traces.',
    equationLatex: String.raw`\mathcal{E} = -N\frac{d\Phi_B}{dt}`,
    defaultWidth: 510,
    defaultHeight: 330,
    params: [
      { key: 'freq', label: 'Osc Freq', min: 0.3, max: 3.0, step: 0.1, defaultValue: 1.2, unit: 'Hz' },
      { key: 'turns', label: 'Coil Turns N', min: 2, max: 16, step: 1, defaultValue: 8 },
      { key: 'B0', label: 'Magnet B₀', min: 0.5, max: 3.0, step: 0.25, defaultValue: 1.5, unit: 'T' },
    ],
    createState: () => ({ t: 0, histPhi: [] as number[], histEmf: [] as number[] }),
    step: (s, dt, p) => {
      s.t += dt;
      const omega = 2 * Math.PI * p.freq;
      const x = Math.sin(omega * s.t);
      const vx = omega * Math.cos(omega * s.t);
      const phi = p.B0 * Math.exp(-3.5 * x * x);
      const emf = -p.turns * p.B0 * (-7 * x * vx) * Math.exp(-3.5 * x * x) * 0.08;
      s.histPhi.push(phi);
      s.histEmf.push(emf);
      if (s.histPhi.length > 220) {
        s.histPhi.shift();
        s.histEmf.shift();
      }
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const omega = 2 * Math.PI * p.freq;
      const magX = w * 0.25 + Math.sin(omega * s.t) * (w * 0.14);
      const coilX = w * 0.25;
      const topY = h * 0.28;

      // Solenoid coil loops
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2.5;
      const loops = Math.min(12, Math.round(p.turns));
      for (let i = 0; i < loops; i++) {
        const lx = coilX - 28 + (i / Math.max(1, loops - 1)) * 56;
        ctx.beginPath();
        ctx.ellipse(lx, topY, 6, 30, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Oscillating N/S magnet
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(magX - 30, topY - 11, 30, 22);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(magX, topY - 11, 30, 22);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('N', magX - 20, topY + 4);
      ctx.fillText('S', magX + 10, topY + 4);

      // Glowing light bulb connected to coil
      const curEmf = s.histEmf[s.histEmf.length - 1] || 0;
      const glow = Math.min(1, Math.abs(curEmf) * 0.45);
      const bulbX = w * 0.75;
      const bulbY = topY;
      ctx.fillStyle = `rgba(253, 224, 71, ${0.15 + glow * 0.85})`;
      ctx.beginPath();
      ctx.arc(bulbX, bulbY, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px monospace';
      ctx.fillText(`EMF = ${curEmf.toFixed(2)} V`, bulbX - 36, bulbY + 34);

      // Bottom oscilloscope: Flux & Induced EMF
      const gy = h * 0.56;
      const gh = h * 0.36;
      const gMid = gy + gh * 0.5;
      ctx.strokeStyle = 'rgba(148,163,184,0.22)';
      ctx.beginPath();
      ctx.moveTo(20, gMid);
      ctx.lineTo(w - 20, gMid);
      ctx.stroke();

      const plotArr = (arr: number[], scaleY: number, col: string) => {
        if (arr.length < 2) return;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        arr.forEach((v, i) => {
          const px = 20 + ((w - 40) * i) / 220;
          const py = gMid - Math.max(-1.4, Math.min(1.4, v * scaleY)) * (gh * 0.34);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      };
      plotArr(s.histPhi, 0.4, '#38bdf8');
      plotArr(s.histEmf, 0.35, '#fbbf24');

      ctx.fillStyle = '#38bdf8';
      ctx.font = '11px monospace';
      ctx.fillText('— Flux Φ_B(t)', 14, 18);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('— Induced EMF ε(t)', 125, 18);
    },
  },

  // 14. Parallel Current Wires & Biot-Savart B-Field (E&M)
  {
    id: 'physics-biot-savart',
    title: 'Current Wires & Biot-Savart B-Field',
    category: 'Physics: E&M & Waves',
    description: '2D magnetic field lines around two parallel currents with attractive/repulsive Ampère force.',
    equationLatex: String.raw`\mathbf{B} = \frac{\mu_0 I}{2\pi r}\hat{\phi}, \quad \frac{F}{L} = \frac{\mu_0 I_1 I_2}{2\pi d}`,
    defaultWidth: 480,
    defaultHeight: 330,
    params: [
      { key: 'I1', label: 'Current I₁', min: -5, max: 5, step: 0.5, defaultValue: 3.0, unit: 'A' },
      { key: 'I2', label: 'Current I₂', min: -5, max: 5, step: 0.5, defaultValue: 3.0, unit: 'A' },
      { key: 'sep', label: 'Distance d', min: 0.2, max: 0.7, step: 0.05, defaultValue: 0.4 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, _s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const w1 = { x: (0.5 - p.sep / 2) * w, y: 0.52 * h, I: p.I1 };
      const w2 = { x: (0.5 + p.sep / 2) * w, y: 0.52 * h, I: p.I2 };
      const wires = [w1, w2];

      const cols = 18;
      const rows = 12;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const gx = ((c + 0.5) / cols) * w;
          const gy = ((r + 0.5) / rows) * h;
          let bx = 0;
          let by = 0;
          for (const wire of wires) {
            const dx = gx - wire.x;
            const dy = gy - wire.y;
            const r2 = dx * dx + dy * dy + 240;
            // B = I * (-dy, dx) / r^2
            bx += (wire.I * -dy) / r2;
            by += (wire.I * dx) / r2;
          }
          const mag = Math.hypot(bx, by);
          if (mag < 1e-6) continue;
          const len = Math.min(16, Math.max(5, Math.log1p(mag * 4500) * 4));
          const ux = (bx / mag) * len;
          const uy = (by / mag) * len;
          ctx.strokeStyle = `rgba(52, 211, 153, ${Math.min(0.88, 0.25 + mag * 350)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(gx - ux * 0.5, gy - uy * 0.5);
          ctx.lineTo(gx + ux * 0.5, gy + uy * 0.5);
          ctx.stroke();
        }
      }

      // Draw wires and force arrows
      const attract = p.I1 * p.I2 > 0;
      const repel = p.I1 * p.I2 < 0;
      wires.forEach((wire, idx) => {
        ctx.fillStyle = wire.I >= 0 ? '#38bdf8' : '#f472b6';
        ctx.beginPath();
        ctx.arc(wire.x, wire.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.font = 'bold 14px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(wire.I >= 0 ? '⊙' : '⊗', wire.x, wire.y);

        if (attract || repel) {
          const dir = (idx === 0 ? 1 : -1) * (attract ? 1 : -1);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(wire.x, wire.y - 22);
          ctx.lineTo(wire.x + dir * 28, wire.y - 22);
          ctx.stroke();
        }
      });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(
        `${attract ? 'ATTRACTIVE (same dir)' : repel ? 'REPULSIVE (opposite)' : 'ZERO FORCE'}   I₁=${p.I1}A  I₂=${p.I2}A`,
        12,
        18
      );
    },
  },
];
