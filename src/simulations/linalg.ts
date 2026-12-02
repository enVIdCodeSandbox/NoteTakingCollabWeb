import type { SimulationDef } from './types';

export const LINALG_SIMULATIONS: SimulationDef[] = [
  // 1. 2x2 Matrix Transformation & Eigenvectors
  {
    id: 'linalg-2d-transform',
    title: '2×2 Matrix Transform & Eigenvectors',
    category: 'Linear Algebra',
    description: 'Watch A morph the coordinate grid, scale the unit square by det(A), and preserve eigenvector spans.',
    equationLatex: String.raw`A = \begin{bmatrix} a & b \\ c & d \end{bmatrix}, \quad A\mathbf{v} = \lambda\mathbf{v}`,
    defaultWidth: 500,
    defaultHeight: 340,
    params: [
      { key: 'a', label: 'a (1,1)', min: -2.5, max: 2.5, step: 0.1, defaultValue: 1.4 },
      { key: 'b', label: 'b (1,2)', min: -2.5, max: 2.5, step: 0.1, defaultValue: 0.6 },
      { key: 'c', label: 'c (2,1)', min: -2.5, max: 2.5, step: 0.1, defaultValue: 0.2 },
      { key: 'd', label: 'd (2,2)', min: -2.5, max: 2.5, step: 0.1, defaultValue: 1.1 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.54;
      const scale = Math.min(w, h) * 0.14;

      // Smoothly oscillate blend from Identity (0) to Matrix A (1)
      const alpha = 0.5 - 0.5 * Math.cos(s.t * 1.1);
      const ma = 1 + (p.a - 1) * alpha;
      const mb = p.b * alpha;
      const mc = p.c * alpha;
      const md = 1 + (p.d - 1) * alpha;

      const tx = (x: number, y: number) => cx + (ma * x + mb * y) * scale;
      const ty = (x: number, y: number) => cy - (mc * x + md * y) * scale;

      // Faint reference grid
      ctx.strokeStyle = 'rgba(148,163,184,0.08)';
      ctx.lineWidth = 1;
      for (let g = -4; g <= 4; g++) {
        ctx.beginPath();
        ctx.moveTo(cx + g * scale, 0);
        ctx.lineTo(cx + g * scale, h);
        ctx.moveTo(0, cy - g * scale);
        ctx.lineTo(w, cy - g * scale);
        ctx.stroke();
      }

      // Transformed grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 1;
      for (let g = -4; g <= 4; g++) {
        ctx.beginPath();
        ctx.moveTo(tx(g, -4), ty(g, -4));
        ctx.lineTo(tx(g, 4), ty(g, 4));
        ctx.moveTo(tx(-4, g), ty(-4, g));
        ctx.lineTo(tx(4, g), ty(4, g));
        ctx.stroke();
      }

      // Transformed unit square (Area = |det(A)|)
      const det = p.a * p.d - p.b * p.c;
      ctx.fillStyle = det >= 0 ? 'rgba(52, 211, 153, 0.18)' : 'rgba(244, 63, 94, 0.2)';
      ctx.beginPath();
      ctx.moveTo(tx(0, 0), ty(0, 0));
      ctx.lineTo(tx(1, 0), ty(1, 0));
      ctx.lineTo(tx(1, 1), ty(1, 1));
      ctx.lineTo(tx(0, 1), ty(0, 1));
      ctx.closePath();
      ctx.fill();

      // Eigenvalues & Eigenvectors of A
      const tr = p.a + p.d;
      const disc = tr * tr - 4 * det;
      if (disc >= 0) {
        const sDisc = Math.sqrt(disc);
        const lams = [(tr + sDisc) / 2, (tr - sDisc) / 2];
        for (const lam of lams) {
          let ex = p.b;
          let ey = lam - p.a;
          if (Math.hypot(ex, ey) < 1e-4) {
            ex = lam - p.d;
            ey = p.c;
          }
          if (Math.hypot(ex, ey) < 1e-4) {
            ex = 1;
            ey = 0;
          }
          const len = Math.hypot(ex, ey);
          ex /= len;
          ey /= len;
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(tx(-ex * 4, -ey * 4), ty(-ex * 4, -ey * 4));
          ctx.lineTo(tx(ex * 4, ey * 4), ty(ex * 4, ey * 4));
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Transformed basis vectors i' and j'
      const drawBasis = (x: number, y: number, col: string, lbl: string) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 12px monospace';
        ctx.fillText(lbl, x + 5, y - 4);
      };
      drawBasis(tx(1, 0), ty(1, 0), '#34d399', 'î′');
      drawBasis(tx(0, 1), ty(0, 1), '#f472b6', 'ĵ′');

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      const eigStr =
        disc >= 0
          ? `λ₁=${((tr + Math.sqrt(disc)) / 2).toFixed(2)}, λ₂=${((tr - Math.sqrt(disc)) / 2).toFixed(2)}`
          : `Complex λ = ${(tr / 2).toFixed(2)} ± ${((Math.sqrt(-disc)) / 2).toFixed(2)}i`;
      ctx.fillText(`det(A)=${det.toFixed(2)}   tr(A)=${tr.toFixed(2)}   ${eigStr}`, 12, 18);
    },
  },

  // 2. SVD Geometric Decomposition (U Σ V^T)
  {
    id: 'linalg-svd-ellipse',
    title: 'SVD Geometry (A = U Σ Vᵀ)',
    category: 'Linear Algebra',
    description: 'Decompose any 2×2 matrix into Rotation (Vᵀ) → Axis Stretch (Σ) → Rotation (U) on the unit circle.',
    equationLatex: String.raw`A = U \Sigma V^{T}, \quad \sigma_1 \ge \sigma_2 \ge 0`,
    defaultWidth: 500,
    defaultHeight: 330,
    params: [
      { key: 'a', label: 'a', min: -2.2, max: 2.2, step: 0.1, defaultValue: 1.6 },
      { key: 'b', label: 'b', min: -2.2, max: 2.2, step: 0.1, defaultValue: 0.8 },
      { key: 'c', label: 'c', min: -2.2, max: 2.2, step: 0.1, defaultValue: -0.4 },
      { key: 'd', label: 'd', min: -2.2, max: 2.2, step: 0.1, defaultValue: 1.2 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      // Compute 2x2 SVD analytically via A^T A eigen-decomposition
      const ata00 = p.a * p.a + p.c * p.c;
      const ata01 = p.a * p.b + p.c * p.d;
      const ata11 = p.b * p.b + p.d * p.d;
      const tr = ata00 + ata11;
      const det = ata00 * ata11 - ata01 * ata01;
      const disc = Math.sqrt(Math.max(0, tr * tr - 4 * det));
      const s1 = Math.sqrt(Math.max(0, (tr + disc) / 2));
      const s2 = Math.sqrt(Math.max(0, (tr - disc) / 2));
      const thetaV = 0.5 * Math.atan2(2 * ata01, ata00 - ata11);

      const cx = w * 0.5;
      const cy = h * 0.55;
      const scale = Math.min(w, h) * 0.16;

      // Cycle smoothly through stages 0->1 (V^T), 1->2 (Sigma), 2->3 (U)
      const phase = (s.t * 0.55) % 3.5;
      const frac = Math.min(1, phase / 3.0);

      // Unit circle reference
      ctx.strokeStyle = 'rgba(148,163,184,0.25)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Transformed ellipse A * u(theta) interpolated from I to A
      const ma = 1 + (p.a - 1) * frac;
      const mb = p.b * frac;
      const mc = p.c * frac;
      const md = 1 + (p.d - 1) * frac;

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const th = (i / 120) * Math.PI * 2;
        const ux = Math.cos(th);
        const uy = Math.sin(th);
        const px = cx + (ma * ux + mb * uy) * scale;
        const py = cy - (mc * ux + md * uy) * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Right singular vectors v1, v2 mapped through current matrix
      const v1x = Math.cos(thetaV);
      const v1y = Math.sin(thetaV);
      const v2x = -v1y;
      const v2y = v1x;

      const drawSemi = (vx: number, vy: number, col: string, lbl: string) => {
        const px = cx + (ma * vx + mb * vy) * scale;
        const py = cy - (mc * vx + md * vy) * scale;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 11px monospace';
        ctx.fillText(lbl, px + 5, py);
      };
      drawSemi(v1x, v1y, '#fbbf24', `σ₁u₁`);
      drawSemi(v2x, v2y, '#f472b6', `σ₂u₂`);

      const cond = s2 > 1e-4 ? (s1 / s2).toFixed(2) : '∞';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`σ₁ = ${s1.toFixed(2)}   σ₂ = ${s2.toFixed(2)}   Cond κ = ${cond}`, 12, 18);
    },
  },

  // 3. Vector Projection & Gram-Schmidt Orthonormalization
  {
    id: 'linalg-gram-schmidt',
    title: 'Projection & Gram-Schmidt Basis',
    category: 'Linear Algebra',
    description: 'Decompose v into parallel projection proj_u(v) + orthogonal component v⊥ and orthonormalize.',
    equationLatex: String.raw`\mathrm{proj}_{\mathbf{u}}\mathbf{v} = \frac{\mathbf{v}\cdot\mathbf{u}}{\|\mathbf{u}\|^2}\mathbf{u}, \quad \mathbf{v}_\perp = \mathbf{v} - \mathrm{proj}_{\mathbf{u}}\mathbf{v}`,
    defaultWidth: 500,
    defaultHeight: 330,
    params: [
      { key: 'uAngle', label: 'Angle u', min: -180, max: 180, step: 5, defaultValue: 18, unit: '°' },
      { key: 'uLen', label: '|u|', min: 0.8, max: 3.5, step: 0.1, defaultValue: 2.6 },
      { key: 'vAngle', label: 'Angle v', min: -180, max: 180, step: 5, defaultValue: 68, unit: '°' },
      { key: 'vLen', label: '|v|', min: 0.8, max: 3.5, step: 0.1, defaultValue: 2.3 },
    ],
    createState: () => ({ t: 0 }),
    step: (s, dt) => {
      s.t += dt;
    },
    draw: (ctx, w, h, _s, p) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.44;
      const cy = h * 0.62;
      const scale = Math.min(w, h) * 0.16;

      ctx.strokeStyle = 'rgba(148,163,184,0.16)';
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(w, cy);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
      ctx.stroke();

      const ur = (p.uAngle * Math.PI) / 180;
      const vr = (p.vAngle * Math.PI) / 180;
      const ux = p.uLen * Math.cos(ur);
      const uy = p.uLen * Math.sin(ur);
      const vx = p.vLen * Math.cos(vr);
      const vy = p.vLen * Math.sin(vr);

      const dot = ux * vx + uy * vy;
      const u2 = ux * ux + uy * uy;
      const k = dot / u2;
      const px = k * ux;
      const py = k * uy;

      const sx = (x: number) => cx + x * scale;
      const sy = (y: number) => cy - y * scale;

      // Dashed span line of u
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(sx(-ux * 2.5), sy(-uy * 2.5));
      ctx.lineTo(sx(ux * 2.5), sy(uy * 2.5));
      ctx.stroke();
      ctx.setLineDash([]);

      // Orthogonal drop v_perp (dashed)
      ctx.strokeStyle = '#f472b6';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx(px), sy(py));
      ctx.lineTo(sx(vx), sy(vy));
      ctx.stroke();
      ctx.setLineDash([]);

      const arrow = (x1: number, y1: number, x2: number, y2: number, col: string, lbl: string) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 12px monospace';
        ctx.fillText(lbl, x2 + 6, y2 - 4);
      };

      arrow(cx, cy, sx(ux), sy(uy), '#38bdf8', 'u');
      arrow(cx, cy, sx(vx), sy(vy), '#a78bfa', 'v');
      arrow(cx, cy, sx(px), sy(py), '#fbbf24', 'proj_u(v)');

      // Unit orthonormal basis q1, q2
      const q1x = ux / p.uLen;
      const q1y = uy / p.uLen;
      const ox = vx - px;
      const oy = vy - py;
      const oLen = Math.hypot(ox, oy);
      arrow(cx, cy, sx(q1x), sy(q1y), '#34d399', 'q̂₁');
      if (oLen > 0.05) {
        arrow(cx, cy, sx(ox / oLen), sy(oy / oLen), '#34d399', 'q̂₂');
      }

      const cosT = Math.max(-1, Math.min(1, dot / (p.uLen * p.vLen)));
      const deg = (Math.acos(cosT) * 180) / Math.PI;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`u·v = ${dot.toFixed(2)}   θ = ${deg.toFixed(1)}°   |v⊥| = ${oLen.toFixed(2)}`, 12, 18);
    },
  },
];
