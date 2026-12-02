import type { SimulationDef } from './types';

export const CHEMISTRY_SIMULATIONS: SimulationDef[] = [
  // 1. Ideal Gas Kinetics & Maxwell-Boltzmann Distribution
  {
    id: 'chem-gas-kinetics',
    title: 'Gas Kinetics & Maxwell-Boltzmann',
    category: 'Chemistry',
    description: 'Elastic gas particles in a chamber with live speed distribution & pressure calculation.',
    equationLatex: String.raw`PV = Nk_BT, \quad f(v) \propto v^2 e^{-mv^2 / (2k_BT)}`,
    defaultWidth: 520,
    defaultHeight: 320,
    params: [
      { key: 'temp', label: 'Temp T', min: 100, max: 900, step: 10, defaultValue: 300, unit: 'K' },
      { key: 'count', label: 'Particles', min: 20, max: 120, step: 5, defaultValue: 65 },
      { key: 'volume', label: 'Chamber W', min: 0.45, max: 1.0, step: 0.05, defaultValue: 0.85 },
    ],
    createState: (p) => {
      const particles = [];
      const speedScale = Math.sqrt(p.temp / 300) * 120;
      for (let i = 0; i < 120; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speedScale * (0.4 + Math.random() * 1.2);
        particles.push({
          x: 20 + Math.random() * 200,
          y: 20 + Math.random() * 200,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
        });
      }
      return { particles, lastTemp: p.temp, wallImpulse: 0, pressure: 1.0 };
    },
    step: (s, dt, p) => {
      const n = Math.round(p.count);
      const ratio = Math.sqrt(p.temp / (s.lastTemp || 300));
      if (Math.abs(ratio - 1) > 0.001) {
        for (const pt of s.particles) {
          pt.vx *= ratio;
          pt.vy *= ratio;
        }
        s.lastTemp = p.temp;
      }

      const boxW = 260 * p.volume;
      const boxH = 260;
      let impulse = 0;
      for (let i = 0; i < n; i++) {
        const pt = s.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.x < 8) {
          pt.x = 8;
          pt.vx = Math.abs(pt.vx);
          impulse += Math.abs(pt.vx);
        } else if (pt.x > boxW - 8) {
          pt.x = boxW - 8;
          pt.vx = -Math.abs(pt.vx);
          impulse += Math.abs(pt.vx);
        }
        if (pt.y < 8) {
          pt.y = 8;
          pt.vy = Math.abs(pt.vy);
          impulse += Math.abs(pt.vy);
        } else if (pt.y > boxH - 8) {
          pt.y = boxH - 8;
          pt.vy = -Math.abs(pt.vy);
          impulse += Math.abs(pt.vy);
        }
      }
      // Simple elastic collisions
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = s.particles[i];
          const b = s.particles[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 81 && d2 > 0.01) {
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            const dvx = a.vx - b.vx;
            const dvy = a.vy - b.vy;
            const dot = dvx * nx + dvy * ny;
            if (dot > 0) {
              a.vx -= dot * nx;
              a.vy -= dot * ny;
              b.vx += dot * nx;
              b.vy += dot * ny;
            }
          }
        }
      }
      s.pressure = s.pressure * 0.92 + (impulse / Math.max(dt, 0.005) / 18000) * 0.08;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const n = Math.round(p.count);
      const pad = 20;
      const chW = 260 * p.volume;
      const chH = Math.min(260, h - 48);

      // Chamber
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(pad, pad + 12, chW, chH);

      // Piston wall
      ctx.fillStyle = '#334155';
      ctx.fillRect(pad + chW, pad + 12, 8, chH);

      const bins = new Array(10).fill(0);
      for (let i = 0; i < n; i++) {
        const pt = s.particles[i];
        const spd = Math.hypot(pt.vx, pt.vy);
        const bin = Math.min(9, Math.floor(spd / 45));
        bins[bin]++;
        const heat = Math.min(1, spd / 320);
        ctx.fillStyle = `rgb(${Math.floor(80 + heat * 175)}, ${Math.floor(190 - heat * 90)}, ${Math.floor(255 - heat * 180)})`;
        ctx.beginPath();
        ctx.arc(pad + Math.min(chW - 4, pt.x), pad + 12 + (pt.y / 260) * chH, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Maxwell-Boltzmann histogram on right
      const hx = 305;
      const hw = w - hx - 16;
      const hy = pad + 26;
      const hh = h - 78;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.fillText('Speed Distribution', hx, hy - 8);
      const bw = hw / bins.length;
      const maxBin = Math.max(10, ...bins);
      bins.forEach((cnt, i) => {
        const bh = (cnt / maxBin) * hh;
        ctx.fillStyle = '#a78bfa';
        ctx.fillRect(hx + i * bw + 1, hy + hh - bh, bw - 3, bh);
      });

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`T=${p.temp}K   N=${n}   P≈${s.pressure.toFixed(2)} atm`, pad, 18);
    },
  },

  // 2. Chemical Reaction Kinetics (A <-> B -> C)
  {
    id: 'chem-reaction-kinetics',
    title: 'Reaction Kinetics (A ⇌ B → C)',
    category: 'Chemistry',
    description: 'Coupled ODE solver for reversible & sequential chemical kinetics with temperature scaling.',
    equationLatex: String.raw`\mathrm{A} \xrightleftharpoons[k_{-1}]{k_1} \mathrm{B} \xrightarrow{k_2} \mathrm{C}`,
    defaultWidth: 500,
    defaultHeight: 310,
    params: [
      { key: 'k1', label: 'k₁ (A→B)', min: 0.1, max: 3.0, step: 0.1, defaultValue: 1.2 },
      { key: 'km1', label: 'k₋₁ (B→A)', min: 0, max: 2.0, step: 0.1, defaultValue: 0.35 },
      { key: 'k2', label: 'k₂ (B→C)', min: 0, max: 2.5, step: 0.1, defaultValue: 0.5 },
    ],
    createState: () => ({ A: 1.0, B: 0.0, C: 0.0, t: 0, hist: [] as { a: number; b: number; c: number }[] }),
    step: (s, dt, p) => {
      const h = Math.min(dt, 0.04);
      const dA = -p.k1 * s.A + p.km1 * s.B;
      const dB = p.k1 * s.A - (p.km1 + p.k2) * s.B;
      const dC = p.k2 * s.B;
      s.A = Math.max(0, s.A + dA * h);
      s.B = Math.max(0, s.B + dB * h);
      s.C = Math.max(0, s.C + dC * h);
      s.t += h;
      s.hist.push({ a: s.A, b: s.B, c: s.C });
      if (s.hist.length > 300) s.hist.shift();
    },
    draw: (ctx, w, h, s) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const padL = 38;
      const padB = 34;
      const padT = 34;
      const gw = w - padL - 20;
      const gh = h - padT - padB;

      // Axes
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, padT + gh);
      ctx.lineTo(padL + gw, padT + gh);
      ctx.stroke();

      const drawCurve = (key: 'a' | 'b' | 'c', color: string) => {
        if (s.hist.length < 2) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        s.hist.forEach((pt: any, i: number) => {
          const px = padL + (gw * i) / 300;
          const py = padT + gh - pt[key] * gh;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      };

      drawCurve('a', '#38bdf8');
      drawCurve('b', '#fbbf24');
      drawCurve('c', '#34d399');

      ctx.font = '11px monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`[A]=${s.A.toFixed(2)}M`, padL, 20);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(`[B]=${s.B.toFixed(2)}M`, padL + 95, 20);
      ctx.fillStyle = '#34d399';
      ctx.fillText(`[C]=${s.C.toFixed(2)}M`, padL + 190, 20);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`t=${s.t.toFixed(1)}s`, w - 80, 20);
    },
  },

  // 3. Hydrogen Atomic Orbitals
  {
    id: 'chem-atomic-orbitals',
    title: 'Hydrogen Atomic Orbitals',
    category: 'Chemistry',
    description: '2D slice of Hydrogen wavefunction probability density |ψₙₗₘ|² with phase coloring.',
    equationLatex: String.raw`\psi_{n,l,m}(r,\theta,\phi) = R_{nl}(r) Y_l^m(\theta,\phi)`,
    defaultWidth: 440,
    defaultHeight: 340,
    params: [
      { key: 'orbital', label: 'Mode (1s-3d)', min: 0, max: 4, step: 1, defaultValue: 2 },
      { key: 'zoom', label: 'Scale', min: 0.6, max: 2.0, step: 0.1, defaultValue: 1.0 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const mode = Math.round(p.orbital);
      const names = ['1s (n=1, l=0)', '2s (n=2, l=0)', '2p_z (n=2, l=1)', '3d_z² (n=3, l=2)', '3d_xz (n=3, l=2)'];
      const step = 4;
      const cx = w / 2;
      const cy = h / 2;
      const scale = 0.085 / p.zoom;

      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const rx = (x - cx) * scale;
          const rz = (cy - y) * scale;
          const r = Math.hypot(rx, rz) + 1e-4;
          const cosT = rz / r;
          const sinT = rx / r;

          let psi = 0;
          if (mode === 0) {
            psi = Math.exp(-r * 1.1);
          } else if (mode === 1) {
            psi = (2 - r * 0.85) * Math.exp(-r * 0.45) * 0.65;
          } else if (mode === 2) {
            psi = r * Math.exp(-r * 0.55) * cosT * 0.9;
          } else if (mode === 3) {
            psi = r * r * Math.exp(-r * 0.36) * (3 * cosT * cosT - 1) * 0.085;
          } else {
            psi = r * r * Math.exp(-r * 0.36) * sinT * cosT * 0.22;
          }

          const pulse = 0.88 + 0.12 * Math.sin(s.t * 2.5);
          const prob = Math.min(1, Math.abs(psi) * 1.8 * pulse);
          if (prob < 0.03) continue;
          if (psi >= 0) {
            ctx.fillStyle = `rgba(56, 189, 248, ${prob * 0.92})`;
          } else {
            ctx.fillStyle = `rgba(244, 114, 182, ${prob * 0.92})`;
          }
          ctx.fillRect(x, y, step, step);
        }
      }

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`Orbital: ${names[mode] || names[0]}   (+ blue / − pink phase)`, 12, 20);
    },
  },
];
