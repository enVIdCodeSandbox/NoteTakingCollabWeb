import type { SimulationDef } from './types';

export const BIOLOGY_SIMULATIONS: SimulationDef[] = [
  // 1. Lotka-Volterra Predator-Prey Ecosystem
  {
    id: 'bio-lotka-volterra',
    title: 'Predator-Prey (Lotka-Volterra)',
    category: 'Biology',
    description: 'Ecological population dynamics with coupled oscillation time-series & phase portrait.',
    equationLatex: String.raw`\dot{x} = \alpha x - \beta xy, \quad \dot{y} = \delta xy - \gamma y`,
    defaultWidth: 520,
    defaultHeight: 320,
    params: [
      { key: 'alpha', label: 'Prey Growth α', min: 0.2, max: 2.5, step: 0.1, defaultValue: 1.1 },
      { key: 'beta', label: 'Predation β', min: 0.1, max: 1.5, step: 0.05, defaultValue: 0.4 },
      { key: 'delta', label: 'Pred. Gain δ', min: 0.05, max: 1.0, step: 0.05, defaultValue: 0.2 },
      { key: 'gamma', label: 'Pred. Death γ', min: 0.1, max: 1.5, step: 0.05, defaultValue: 0.45 },
    ],
    createState: () => ({ prey: 4.5, pred: 2.0, hist: [] as { x: number; y: number }[] }),
    step: (s, dt, p) => {
      const h = Math.min(dt, 0.04) * 1.5;
      const dx = p.alpha * s.prey - p.beta * s.prey * s.pred;
      const dy = p.delta * s.prey * s.pred - p.gamma * s.pred;
      s.prey = Math.max(0.05, Math.min(25, s.prey + dx * h));
      s.pred = Math.max(0.05, Math.min(25, s.pred + dy * h));
      s.hist.push({ x: s.prey, y: s.pred });
      if (s.hist.length > 260) s.hist.shift();
    },
    draw: (ctx, w, h, s) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const split = Math.floor(w * 0.62);
      const pad = 28;
      const gh = h - pad * 2;

      // Time series (left)
      ctx.strokeStyle = '#334155';
      ctx.strokeRect(pad, pad, split - pad - 10, gh);
      if (s.hist.length > 1) {
        const maxV = Math.max(10, ...s.hist.map((d: any) => Math.max(d.x, d.y)));
        const plot = (key: 'x' | 'y', color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          s.hist.forEach((pt: any, i: number) => {
            const px = pad + ((split - pad - 10) * i) / 260;
            const py = pad + gh - (pt[key] / maxV) * gh;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
        };
        plot('x', '#34d399');
        plot('y', '#fb7185');
      }

      // Phase portrait (right)
      const pw = w - split - pad;
      ctx.strokeStyle = '#334155';
      ctx.strokeRect(split, pad, pw, gh);
      if (s.hist.length > 1) {
        const maxX = Math.max(10, ...s.hist.map((d: any) => d.x));
        const maxY = Math.max(10, ...s.hist.map((d: any) => d.y));
        ctx.strokeStyle = '#a78bfa';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        s.hist.forEach((pt: any, i: number) => {
          const px = split + (pt.x / maxX) * pw;
          const py = pad + gh - (pt.y / maxY) * gh;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      ctx.font = '11px monospace';
      ctx.fillStyle = '#34d399';
      ctx.fillText(`Prey: ${s.prey.toFixed(1)}`, pad, 18);
      ctx.fillStyle = '#fb7185';
      ctx.fillText(`Predator: ${s.pred.toFixed(1)}`, pad + 90, 18);
      ctx.fillStyle = '#a78bfa';
      ctx.fillText('Phase Space', split, 18);
    },
  },

  // 2. Neuron Action Potential (FitzHugh-Nagumo)
  {
    id: 'bio-neuron-spike',
    title: 'Neuron Action Potential',
    category: 'Biology',
    description: 'Excitable membrane dynamics (FitzHugh-Nagumo) showing depolarization spikes & refractory recovery.',
    equationLatex: String.raw`\dot{v} = v - \frac{v^3}{3} - w + I_{\mathrm{ext}}, \quad \tau\dot{w} = v + a - bw`,
    defaultWidth: 500,
    defaultHeight: 300,
    params: [
      { key: 'Iext', label: 'Stimulus I', min: 0, max: 1.5, step: 0.05, defaultValue: 0.55 },
      { key: 'tau', label: 'Recovery τ', min: 5, max: 25, step: 1, defaultValue: 12.5 },
    ],
    createState: () => ({ v: -1.1, w: -0.6, histV: [] as number[], histW: [] as number[] }),
    step: (s, dt, p) => {
      const a = 0.7;
      const b = 0.8;
      const sub = 6;
      const h = (Math.min(dt, 0.04) * 12) / sub;
      for (let i = 0; i < sub; i++) {
        const dv = s.v - (s.v * s.v * s.v) / 3 - s.w + p.Iext;
        const dw = (s.v + a - b * s.w) / p.tau;
        s.v += dv * h;
        s.w += dw * h;
      }
      s.histV.push(s.v);
      s.histW.push(s.w);
      if (s.histV.length > 280) {
        s.histV.shift();
        s.histW.shift();
      }
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const pad = 28;
      const gh = h - pad * 2;
      const midY = pad + gh * 0.55;

      // Threshold line
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pad, midY - 12);
      ctx.lineTo(w - pad, midY - 12);
      ctx.stroke();
      ctx.setLineDash([]);

      // W recovery
      if (s.histW.length > 1) {
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        s.histW.forEach((val: number, i: number) => {
          const px = pad + ((w - pad * 2) * i) / 280;
          const py = midY - val * (gh * 0.2);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      // V membrane potential
      if (s.histV.length > 1) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        s.histV.forEach((val: number, i: number) => {
          const px = pad + ((w - pad * 2) * i) / 280;
          const py = midY - val * (gh * 0.2);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      const mV = Math.round(-70 + (s.v + 1.2) * 35);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`Vₘ ≈ ${mV} mV   Stimulus I = ${p.Iext.toFixed(2)}`, pad, 18);
    },
  },

  // 3. Spatial SIR Epidemic Model
  {
    id: 'bio-epidemic-sir',
    title: 'Spatial SIR Epidemic Model',
    category: 'Biology',
    description: 'Agent-based Susceptible-Infected-Recovered spread with live epidemiological curves.',
    equationLatex: String.raw`\frac{dS}{dt} = -\beta SI, \quad \frac{dI}{dt} = \beta SI - \gamma I, \quad \frac{dR}{dt} = \gamma I`,
    defaultWidth: 520,
    defaultHeight: 320,
    params: [
      { key: 'infectR', label: 'Infect Radius', min: 6, max: 24, step: 1, defaultValue: 13, unit: 'px' },
      { key: 'recoverT', label: 'Recovery Time', min: 2, max: 15, step: 0.5, defaultValue: 6.5, unit: 's' },
      { key: 'mobility', label: 'Mobility', min: 10, max: 90, step: 5, defaultValue: 45 },
    ],
    createState: () => {
      const agents = [];
      for (let i = 0; i < 90; i++) {
        const ang = Math.random() * Math.PI * 2;
        agents.push({
          x: 10 + Math.random() * 240,
          y: 10 + Math.random() * 240,
          vx: Math.cos(ang),
          vy: Math.sin(ang),
          state: i < 3 ? 1 : 0, // 0=S, 1=I, 2=R
          timer: 0,
        });
      }
      return { agents, hist: [] as { s: number; i: number; r: number }[] };
    },
    step: (s, dt, p) => {
      const h = Math.min(dt, 0.05);
      const r2 = p.infectR * p.infectR;
      for (const a of s.agents) {
        a.x += a.vx * p.mobility * h;
        a.y += a.vy * p.mobility * h;
        if (a.x < 6 || a.x > 254) a.vx *= -1;
        if (a.y < 6 || a.y > 254) a.vy *= -1;
        a.x = Math.max(6, Math.min(254, a.x));
        a.y = Math.max(6, Math.min(254, a.y));
        if (a.state === 1) {
          a.timer += h;
          if (a.timer >= p.recoverT) a.state = 2;
        }
      }
      for (let i = 0; i < s.agents.length; i++) {
        if (s.agents[i].state !== 1) continue;
        for (let j = 0; j < s.agents.length; j++) {
          if (s.agents[j].state !== 0) continue;
          const dx = s.agents[i].x - s.agents[j].x;
          const dy = s.agents[i].y - s.agents[j].y;
          if (dx * dx + dy * dy < r2) {
            s.agents[j].state = 1;
            s.agents[j].timer = 0;
          }
        }
      }
      let sc = 0, ic = 0, rc = 0;
      for (const a of s.agents) {
        if (a.state === 0) sc++;
        else if (a.state === 1) ic++;
        else rc++;
      }
      s.hist.push({ s: sc, i: ic, r: rc });
      if (s.hist.length > 220) s.hist.shift();
    },
    draw: (ctx, w, h, s) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const pad = 18;
      const box = Math.min(256, h - 42);
      ctx.strokeStyle = '#334155';
      ctx.strokeRect(pad, pad + 12, box, box);

      const colors = ['#38bdf8', '#f43f5e', '#34d399'];
      for (const a of s.agents) {
        ctx.fillStyle = colors[a.state];
        ctx.beginPath();
        ctx.arc(pad + (a.x / 260) * box, pad + 12 + (a.y / 260) * box, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Graph on right
      const gx = pad + box + 16;
      const gw = w - gx - 14;
      const gy = pad + 12;
      const gh = box;
      ctx.strokeStyle = '#334155';
      ctx.strokeRect(gx, gy, gw, gh);

      const total = s.agents.length;
      const drawLine = (key: 's' | 'i' | 'r', col: string) => {
        if (s.hist.length < 2) return;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        s.hist.forEach((pt: any, idx: number) => {
          const px = gx + (gw * idx) / 220;
          const py = gy + gh - (pt[key] / total) * gh;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      };
      drawLine('s', '#38bdf8');
      drawLine('i', '#f43f5e');
      drawLine('r', '#34d399');

      const last = s.hist[s.hist.length - 1] || { s: 87, i: 3, r: 0 };
      ctx.font = '11px monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`S:${last.s}`, pad, 18);
      ctx.fillStyle = '#f43f5e';
      ctx.fillText(`I:${last.i}`, pad + 52, 18);
      ctx.fillStyle = '#34d399';
      ctx.fillText(`R:${last.r}`, pad + 104, 18);
    },
  },
];
