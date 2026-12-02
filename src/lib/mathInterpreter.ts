import type { GraphExpression } from '../types/canvas';

export interface InterpretedGraph {
  prompt: string;
  title: string;
  dimension: '2d' | '3d';
  expressions: GraphExpression[];
  xRange: [number, number];
  yRange: [number, number];
  zRange?: [number, number];
  notes?: string;
  animated?: boolean;
}

const COLORS = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#fb7185'];

const ALLOWED_IDENTIFIERS = new Set([
  'x',
  'y',
  'z',
  't',
  'u',
  'theta',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'exp',
  'log',
  'log10',
  'sqrt',
  'abs',
  'pow',
  'floor',
  'ceil',
  'round',
  'sign',
  'min',
  'max',
  'PI',
  'E',
]);

/**
 * Normalizes human / LaTeX math strings into safe JS-evaluatable expressions.
 */
export function normalizeMathExpr(raw: string): string {
  let s = raw.trim();

  // Strip $ or \( \) wrappers
  s = s.replace(/^\$+|\$+$/g, '').replace(/\\left|\\right/g, '');

  // LaTeX fractions & functions
  for (let pass = 0; pass < 3; pass++) {
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '(($1)/($2))');
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, 'sqrt($1)');
  }
  s = s
    .replace(/\\(sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|exp|log|ln|sqrt|abs|floor|ceil)/g, '$1')
    .replace(/\\pi/g, 'pi')
    .replace(/\\theta/g, 'theta')
    .replace(/\\cdot|\\times/g, '*')
    .replace(/[−–—]/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/θ/g, 'theta')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');

  // Spoken math phrases
  s = s
    .replace(/\bsquare root of\s+([a-zA-Z0-9_()+\-*/^.]+)/gi, 'sqrt($1)')
    .replace(/\b([a-zA-Z0-9_)]+)\s+squared\b/gi, '($1)^2')
    .replace(/\b([a-zA-Z0-9_)]+)\s+cubed\b/gi, '($1)^3')
    .replace(/\bto the power of\b/gi, '^')
    .replace(/\bdivided by\b/gi, '/')
    .replace(/\bover\b/gi, '/')
    .replace(/\btimes\b/gi, '*')
    .replace(/\bplus\b/gi, '+')
    .replace(/\bminus\b/gi, '-');

  // Curly braces to parens
  s = s.replace(/\{/g, '(').replace(/\}/g, ')');

  // Constants & functions
  s = s
    .replace(/\bln\s*\(/gi, 'log(')
    .replace(/\bpi\b/gi, 'PI')
    .replace(/(?<![a-zA-Z0-9_])e(?![a-zA-Z0-9_])/g, 'E');

  // Implicit multiplication: 2x -> 2*x, 3(x+1) -> 3*(x+1), )( -> )*(, x(y) -> x*(y) unless function
  const fnPrefix = '(?:sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|exp|log|log10|sqrt|abs|pow|floor|ceil|round|sign|min|max)';
  s = s
    .replace(/(\d)([a-zA-Z(])/g, '$1*$2')
    .replace(/(\))(\d|[a-zA-Z(])/g, '$1*$2')
    .replace(new RegExp(`\\b(x|y|z|t|u|theta|PI|E)\\s*\\(`, 'g'), '$1*(')
    .replace(new RegExp(`(?<!${fnPrefix})\\b(x|y|t|u)(x|y|t|u)\\b`, 'g'), '$1*$2');

  // Exponent ^ -> **
  s = s.replace(/\^/g, '**');

  return s.trim();
}

export function compileMathFn(expr: string, vars: string[] = ['x', 't']): ((...args: number[]) => number) | null {
  const norm = normalizeMathExpr(expr);
  if (!norm) return null;

  // Reject any unexpected identifiers (security & prose filtering)
  const idents = norm.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
  for (const id of idents) {
    if (!ALLOWED_IDENTIFIERS.has(id)) return null;
  }

  try {
    const scopeNames = [
      ...vars,
      'sin',
      'cos',
      'tan',
      'asin',
      'acos',
      'atan',
      'atan2',
      'sinh',
      'cosh',
      'tanh',
      'exp',
      'log',
      'log10',
      'sqrt',
      'abs',
      'pow',
      'floor',
      'ceil',
      'round',
      'sign',
      'min',
      'max',
      'PI',
      'E',
    ];
    const rawFn = new Function(...scopeNames, `"use strict"; return (${norm});`);
    const mathHelpers = [
      Math.sin,
      Math.cos,
      Math.tan,
      Math.asin,
      Math.acos,
      Math.atan,
      Math.atan2,
      Math.sinh,
      Math.cosh,
      Math.tanh,
      Math.exp,
      Math.log,
      Math.log10,
      Math.sqrt,
      Math.abs,
      Math.pow,
      Math.floor,
      Math.ceil,
      Math.round,
      Math.sign,
      Math.min,
      Math.max,
      Math.PI,
      Math.E,
    ];
    const fn = (...args: number[]) => {
      try {
        const val = Number(rawFn(...args, ...mathHelpers));
        return Number.isFinite(val) ? val : NaN;
      } catch {
        return NaN;
      }
    };
    // Probe once to ensure valid syntax & non-trivial math
    fn(...vars.map(() => 1.23));
    return fn;
  } catch {
    return null;
  }
}

function stripLeadingPlotWords(text: string): string {
  return text
    .trim()
    .replace(/^(?:please\s+)?(?:plot|graph|draw|visualize|sketch|show(?:\s+me)?)\s+(?:a\s+|the\s+)?/i, '')
    .trim();
}

/**
 * Interprets human-written math/physics text into a live 2D or 3D graph spec.
 * Returns null cleanly for ordinary non-math prose.
 */
export function interpretHumanMath(rawInput: string): InterpretedGraph | null {
  const prompt = rawInput.trim();
  if (!prompt || prompt.length < 2) return null;

  const cleaned = stripLeadingPlotWords(prompt);
  const lower = cleaned.toLowerCase();

  // 1. Physics: Projectile Motion ("projectile launched at 35 m/s at 50 degrees")
  if (/\b(projectile|launch(?:ed)?|thrown|ball|cannon)\b/i.test(lower) && /\d/.test(lower)) {
    const vMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:m\/s|mps|meters?\s*per\s*second)/i) || lower.match(/(?:v0?|speed|velocity)\s*=?\s*(\d+(?:\.\d+)?)/i);
    const aMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?|°)/i) || lower.match(/(?:angle|theta)\s*=?\s*(\d+(?:\.\d+)?)/i);
    const gMatch = lower.match(/(?:g|gravity)\s*=?\s*(\d+(?:\.\d+)?)/i);

    const v0 = vMatch ? Number(vMatch[1]) : 30;
    const deg = aMatch ? Number(aMatch[1]) : 45;
    const g = gMatch ? Number(gMatch[1]) : 9.81;
    const rad = (deg * Math.PI) / 180;
    const cosA = Math.max(0.05, Math.cos(rad));
    const tanA = Math.tan(rad);
    const range = Math.max(5, (v0 * v0 * Math.sin(2 * rad)) / g);
    const maxH = Math.max(2, (v0 * v0 * Math.sin(rad) ** 2) / (2 * g));
    const coeff = g / (2 * v0 * v0 * cosA * cosA);

    return {
      prompt,
      title: `Projectile Trajectory (${v0} m/s @ ${deg}°)`,
      dimension: '2d',
      expressions: [
        {
          expr: `${tanA.toFixed(4)}*x - ${coeff.toFixed(6)}*x^2`,
          color: '#fbbf24',
          label: `y(x), g=${g}`,
          kind: 'explicit2d',
        },
      ],
      xRange: [0, Math.ceil(range * 1.12)],
      yRange: [0, Math.ceil(maxH * 1.3)],
      notes: `Range ≈ ${range.toFixed(1)} m · Apex ≈ ${maxH.toFixed(1)} m`,
    };
  }

  // 2. Calculus: "derivative of <expr>"
  const derivMatch = cleaned.match(/^(?:the\s+)?derivative\s+of\s+(.+)$/i);
  if (derivMatch) {
    const baseRaw = derivMatch[1].replace(/^(?:f\(x\)|y)\s*=\s*/i, '').trim();
    const fn = compileMathFn(baseRaw, ['x', 't']);
    if (fn) {
      const norm = normalizeMathExpr(baseRaw);
      const h = 0.001;
      const derivExpr = `((${norm.replace(/\bx\b/g, `(x+${h})`)}) - (${norm.replace(/\bx\b/g, `(x-${h})`)})) / ${2 * h}`;
      return {
        prompt,
        title: `f(x) & Derivative f'(x)`,
        dimension: '2d',
        expressions: [
          { expr: baseRaw, color: '#38bdf8', label: `f(x) = ${baseRaw}`, kind: 'explicit2d' },
          { expr: derivExpr, color: '#f472b6', label: `f'(x)`, kind: 'explicit2d' },
        ],
        xRange: [-8, 8],
        yRange: [-8, 8],
        notes: 'Cyan: f(x) · Pink: numerical derivative f\'(x)',
      };
    }
  }

  // 2b. Calculus: "tangent line to <expr> at x=<val>"
  const tanMatch = cleaned.match(/^(?:the\s+)?tangent(?:\s+line)?\s+(?:to|of)\s+(.+?)\s+at\s+(?:x\s*=\s*)?(-?\d+(?:\.\d+)?)$/i);
  if (tanMatch) {
    const baseRaw = tanMatch[1].replace(/^(?:f\(x\)|y)\s*=\s*/i, '').trim();
    const x0 = Number(tanMatch[2]);
    const fn = compileMathFn(baseRaw, ['x', 't']);
    if (fn && Number.isFinite(x0)) {
      const y0 = fn(x0, 0);
      const h = 1e-4;
      const slope = (fn(x0 + h, 0) - fn(x0 - h, 0)) / (2 * h);
      if (Number.isFinite(y0) && Number.isFinite(slope)) {
        return {
          prompt,
          title: `Tangent to f(x) at x=${x0}`,
          dimension: '2d',
          expressions: [
            { expr: baseRaw, color: '#38bdf8', label: `f(x) = ${baseRaw}`, kind: 'explicit2d' },
            { expr: `${slope.toFixed(4)}*(x - (${x0})) + (${y0.toFixed(4)})`, color: '#34d399', label: `Tangent m=${slope.toFixed(2)}`, kind: 'explicit2d' },
          ],
          xRange: [x0 - 5, x0 + 5],
          yRange: [y0 - 5, y0 + 5],
          notes: `Point (${x0}, ${y0.toFixed(2)}) · Slope f'(${x0}) = ${slope.toFixed(3)}`,
        };
      }
    }
  }

  // 2c. Calculus: "integral of <expr> from <a> to <b>"
  const intMatch = cleaned.match(/^(?:the\s+)?integral\s+of\s+(.+?)\s+from\s+(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)$/i);
  if (intMatch) {
    const baseRaw = intMatch[1].replace(/^(?:f\(x\)|y)\s*=\s*/i, '').trim();
    const a = Number(intMatch[2]);
    const b = Number(intMatch[3]);
    const fn = compileMathFn(baseRaw, ['x', 't']);
    if (fn && Number.isFinite(a) && Number.isFinite(b) && b > a) {
      const N = 200;
      const step = (b - a) / N;
      let sum = fn(a, 0) + fn(b, 0);
      let yMin = Math.min(0, fn(a, 0), fn(b, 0));
      let yMax = Math.max(0, fn(a, 0), fn(b, 0));
      for (let i = 1; i < N; i++) {
        const yv = fn(a + i * step, 0);
        if (Number.isFinite(yv)) {
          sum += (i % 2 === 0 ? 2 : 4) * yv;
          if (yv < yMin) yMin = yv;
          if (yv > yMax) yMax = yv;
        }
      }
      const area = (sum * step) / 3;
      const padX = (b - a) * 0.2;
      const padY = Math.max(0.5, (yMax - yMin) * 0.25);
      return {
        prompt,
        title: `Definite Integral on [${a}, ${b}]`,
        dimension: '2d',
        expressions: [{ expr: baseRaw, color: '#fbbf24', label: `f(x) = ${baseRaw}`, kind: 'explicit2d' }],
        xRange: [a - padX, b + padX],
        yRange: [yMin - padY, yMax + padY],
        notes: `∫_${a}^${b} f(x) dx ≈ ${area.toFixed(4)}`,
      };
    }
  }

  // 2d. Calculus BC: Taylor series / Polar rose / Cardioid / RC & RLC E&M curves
  if (/\btaylor\s+series\b/i.test(lower)) {
    if (/\bcos/i.test(lower)) {
      return {
        prompt,
        title: 'Maclaurin Series of cos(x)',
        dimension: '2d',
        expressions: [
          { expr: 'cos(x)', color: '#94a3b8', label: 'cos(x)', kind: 'explicit2d' },
          { expr: '1 - x^2/2 + x^4/24 - x^6/720', color: '#38bdf8', label: 'P₆(x)', kind: 'explicit2d' },
        ],
        xRange: [-5, 5],
        yRange: [-2.5, 2.5],
      };
    }
    if (/\be\^x|exp/i.test(lower)) {
      return {
        prompt,
        title: 'Maclaurin Series of eˣ',
        dimension: '2d',
        expressions: [
          { expr: 'exp(x)', color: '#94a3b8', label: 'eˣ', kind: 'explicit2d' },
          { expr: '1 + x + x^2/2 + x^3/6 + x^4/24 + x^5/120', color: '#34d399', label: 'P₅(x)', kind: 'explicit2d' },
        ],
        xRange: [-4, 4],
        yRange: [-1, 10],
      };
    }
    return {
      prompt,
      title: 'Maclaurin Series of sin(x)',
      dimension: '2d',
      expressions: [
        { expr: 'sin(x)', color: '#94a3b8', label: 'sin(x)', kind: 'explicit2d' },
        { expr: 'x - x^3/6 + x^5/120', color: '#38bdf8', label: 'P₅(x)', kind: 'explicit2d' },
      ],
      xRange: [-5, 5],
      yRange: [-2.5, 2.5],
    };
  }

  if (/\b(polar\s+rose|rose\s+curve)\b/i.test(lower)) {
    const kM = lower.match(/(\d+)\s*(?:petals?|leaves?)/i);
    const k = kM ? Number(kM[1]) : 4;
    return {
      prompt,
      title: `Polar Rose r = 3 cos(${k}θ)`,
      dimension: '2d',
      expressions: [{ expr: `3*cos(${k}*theta)`, color: '#f472b6', label: `r = 3cos(${k}θ)`, kind: 'polar' }],
      xRange: [-4, 4],
      yRange: [-3.5, 3.5],
    };
  }

  if (/\bcardioid\b/i.test(lower)) {
    return {
      prompt,
      title: 'Polar Cardioid r = 2(1 + cos θ)',
      dimension: '2d',
      expressions: [{ expr: '2*(1 + cos(theta))', color: '#38bdf8', label: 'r = 2(1+cosθ)', kind: 'polar' }],
      xRange: [-2, 5],
      yRange: [-3.5, 3.5],
    };
  }

  if (/\brc\s+(charging|circuit|capacitor)\b/i.test(lower)) {
    return {
      prompt,
      title: 'RC Capacitor Charging V(t) = V₀(1 − e^(−t/τ))',
      dimension: '2d',
      expressions: [
        { expr: '5*(1 - exp(-x/2))', color: '#38bdf8', label: 'V_C(t) Charging', kind: 'explicit2d' },
        { expr: '5*exp(-x/2)', color: '#fbbf24', label: 'I(t)·R', kind: 'explicit2d' },
      ],
      xRange: [0, 10],
      yRange: [0, 5.8],
      notes: 'Time constant τ = RC = 2s',
    };
  }

  if (/\brlc\s+resonance\b/i.test(lower)) {
    return {
      prompt,
      title: 'RLC Resonance Amplitude vs ω',
      dimension: '2d',
      expressions: [
        { expr: '10 / sqrt(4 + (x - 9/x)^2)', color: '#38bdf8', label: 'I(ω) low R', kind: 'explicit2d' },
        { expr: '10 / sqrt(25 + (x - 9/x)^2)', color: '#a78bfa', label: 'I(ω) high R', kind: 'explicit2d' },
      ],
      xRange: [0.3, 8],
      yRange: [0, 5.8],
      notes: 'Resonant peak at ω₀ = 3 rad/s',
    };
  }

  // 3. 3D Surface Keywords
  if (/\b(3d\s*ripple|mexican\s*hat|3d\s*wave|radial\s*wave)\b/i.test(lower)) {
    return {
      prompt,
      title: '3D Radial Wave Surface',
      dimension: '3d',
      expressions: [
        { expr: 'sin(sqrt(x^2 + y^2)*1.6 - t*2.5) / (1 + 0.15*(x^2 + y^2))', color: '#38bdf8', label: 'z(x,y,t)', kind: 'surface3d' },
      ],
      xRange: [-6, 6],
      yRange: [-6, 6],
      zRange: [-1.2, 1.2],
      animated: true,
      notes: 'Drag to orbit 3D surface',
    };
  }
  if (/\b(saddle|hyperbolic\s+paraboloid)\b/i.test(lower)) {
    return {
      prompt,
      title: 'Hyperbolic Paraboloid (Saddle)',
      dimension: '3d',
      expressions: [{ expr: '(x^2 - y^2) / 4', color: '#a78bfa', label: 'z = (x² - y²)/4', kind: 'surface3d' }],
      xRange: [-4, 4],
      yRange: [-4, 4],
      zRange: [-4, 4],
      notes: 'Drag to orbit 3D surface',
    };
  }
  if (/\bparaboloid\b/i.test(lower)) {
    return {
      prompt,
      title: '3D Elliptic Paraboloid',
      dimension: '3d',
      expressions: [{ expr: '(x^2 + y^2) / 4', color: '#38bdf8', label: 'z = (x² + y²)/4', kind: 'surface3d' }],
      xRange: [-4, 4],
      yRange: [-4, 4],
      zRange: [0, 8],
      notes: 'Drag to orbit 3D surface',
    };
  }
  if (/\b(3d\s+gaussian|2d\s+normal|bivariate\s+normal)\b/i.test(lower)) {
    return {
      prompt,
      title: '3D Gaussian Surface',
      dimension: '3d',
      expressions: [{ expr: '3 * exp(-(x^2 + y^2) / 4)', color: '#34d399', label: 'z = 3e^(-(x²+y²)/4)', kind: 'surface3d' }],
      xRange: [-4, 4],
      yRange: [-4, 4],
      zRange: [0, 3.5],
      notes: 'Drag to orbit 3D surface',
    };
  }
  if (/\b(3d\s+)?(electric\s+dipole|dipole\s+potential)\b/i.test(lower)) {
    return {
      prompt,
      title: '3D Electric Dipole Potential',
      dimension: '3d',
      expressions: [
        {
          expr: '1/sqrt((x-1.2)^2 + y^2 + 0.35) - 1/sqrt((x+1.2)^2 + y^2 + 0.35)',
          color: '#38bdf8',
          label: 'V(x,y)',
          kind: 'surface3d',
        },
      ],
      xRange: [-4, 4],
      yRange: [-4, 4],
      zRange: [-2, 2],
      notes: 'Electrostatic potential V(x,y)',
    };
  }

  // 4. Natural-Language Physics / Math Curves
  if (/\bdamped\s+(sine|cosine|oscillat|harmonic|wave)\b/i.test(lower)) {
    return {
      prompt,
      title: 'Damped Harmonic Oscillation',
      dimension: '2d',
      expressions: [
        { expr: '4 * exp(-0.25*abs(x)) * cos(3*x - t*2)', color: '#38bdf8', label: 'y(x,t)', kind: 'explicit2d' },
        { expr: '4 * exp(-0.25*abs(x))', color: '#fb7185', label: 'Envelope +', kind: 'explicit2d' },
        { expr: '-4 * exp(-0.25*abs(x))', color: '#fb7185', label: 'Envelope −', kind: 'explicit2d' },
      ],
      xRange: [-10, 10],
      yRange: [-5, 5],
      animated: true,
      notes: 'Underdamped envelope ±Ae^(-γ|x|)',
    };
  }

  if (/\b(traveling\s+wave|standing\s+wave|sine\s+wave|cosine\s+wave)\b/i.test(lower)) {
    const ampM = lower.match(/amp(?:litude)?\s*=?\s*(\d+(?:\.\d+)?)/i);
    const freqM = lower.match(/(?:freq(?:uency)?|omega|k)\s*=?\s*(\d+(?:\.\d+)?)/i);
    const A = ampM ? Number(ampM[1]) : 2;
    const w = freqM ? Number(freqM[1]) : 1.5;
    const isStanding = /standing/i.test(lower);
    const expr = isStanding ? `${A}*sin(${w}*x)*cos(2.5*t)` : `${A}*sin(${w}*x - 2.5*t)`;
    return {
      prompt,
      title: isStanding ? 'Standing Wave' : 'Traveling Sine Wave',
      dimension: '2d',
      expressions: [{ expr, color: '#38bdf8', label: isStanding ? 'Standing Wave' : 'Traveling Wave', kind: 'explicit2d' }],
      xRange: [-8, 8],
      yRange: [-Math.ceil(A * 1.5), Math.ceil(A * 1.5)],
      animated: true,
      notes: `Amplitude ${A}, k=${w}`,
    };
  }

  if (/\b(normal\s+distribution|gaussian|bell\s+curve)\b/i.test(lower)) {
    const muM = lower.match(/mean\s*=?\s*(-?\d+(?:\.\d+)?)/i);
    const sigM = lower.match(/(?:sigma|std|deviation)\s*=?\s*(\d+(?:\.\d+)?)/i);
    const mu = muM ? Number(muM[1]) : 0;
    const sig = Math.max(0.2, sigM ? Number(sigM[1]) : 1);
    return {
      prompt,
      title: `Normal Distribution (μ=${mu}, σ=${sig})`,
      dimension: '2d',
      expressions: [
        {
          expr: `(1/(${sig}*sqrt(2*pi))) * exp(-0.5*((x - (${mu}))/${sig})^2)`,
          color: '#34d399',
          label: `N(${mu}, ${sig}²)`,
          kind: 'explicit2d',
        },
      ],
      xRange: [mu - 4 * sig, mu + 4 * sig],
      yRange: [-0.05, Math.max(0.5, 0.55 / sig)],
    };
  }

  if (/\b(exponential\s+decay|half[\s-]*life|radioactive\s+decay)\b/i.test(lower)) {
    const hlM = lower.match(/half[\s-]*life\s*=?\s*(\d+(?:\.\d+)?)/i);
    const hl = Math.max(0.2, hlM ? Number(hlM[1]) : 3);
    return {
      prompt,
      title: `Exponential Decay (t½ = ${hl})`,
      dimension: '2d',
      expressions: [{ expr: `10 * 0.5^(x / ${hl})`, color: '#fbbf24', label: `N(t) = 10·(½)^(x/${hl})`, kind: 'explicit2d' }],
      xRange: [0, hl * 5],
      yRange: [0, 11],
      notes: `Half-life = ${hl}`,
    };
  }

  if (/\blogistic\s+(growth|curve)\b/i.test(lower)) {
    return {
      prompt,
      title: 'Logistic Growth Curve',
      dimension: '2d',
      expressions: [{ expr: '10 / (1 + exp(-x))', color: '#34d399', label: 'P(x) = K/(1+e^-x)', kind: 'explicit2d' }],
      xRange: [-6, 6],
      yRange: [-0.5, 11],
      notes: 'Carrying capacity K = 10',
    };
  }

  if (/\b(particle\s+in\s+(?:a\s+)?box|infinite\s+well|quantum\s+well)\b/i.test(lower)) {
    const nM = lower.match(/n\s*=?\s*(\d+)/i);
    const n = Math.max(1, Math.min(8, nM ? Number(nM[1]) : 3));
    return {
      prompt,
      title: `Quantum Particle in a Box (n=${n})`,
      dimension: '2d',
      expressions: [
        { expr: `sqrt(2)*sin(${n}*pi*x)*cos(${n * n}*t)`, color: '#a78bfa', label: `Re(ψ_${n})`, kind: 'explicit2d' },
        { expr: `2*(sin(${n}*pi*x))^2`, color: '#38bdf8', label: `|ψ_${n}|²`, kind: 'explicit2d' },
      ],
      xRange: [0, 1],
      yRange: [-2.2, 2.5],
      animated: true,
      notes: `Domain [0, 1] · Cyan: |ψ|² · Violet: ψ(x,t)`,
    };
  }

  if (/\bquantum\s+harmonic\b/i.test(lower)) {
    return {
      prompt,
      title: 'Quantum Harmonic Oscillator (n=2)',
      dimension: '2d',
      expressions: [
        { expr: '(4*x^2 - 2)*exp(-x^2/2)/2', color: '#a78bfa', label: 'ψ₂(x)', kind: 'explicit2d' },
        { expr: 'x^2 / 2', color: '#fb7185', label: 'V(x)=½x²', kind: 'explicit2d' },
      ],
      xRange: [-4, 4],
      yRange: [-2, 5],
    };
  }

  if (/\bmaxwell[\s-]*boltzmann\b/i.test(lower)) {
    return {
      prompt,
      title: 'Maxwell-Boltzmann Speed Distribution',
      dimension: '2d',
      expressions: [
        { expr: '4*x^2*exp(-x^2)', color: '#38bdf8', label: 'T = 300K', kind: 'explicit2d' },
        { expr: '1.5*x^2*exp(-0.5*x^2)', color: '#fbbf24', label: 'T = 600K', kind: 'explicit2d' },
      ],
      xRange: [0, 4],
      yRange: [0, 1.8],
    };
  }

  if (/\bcircle\b/i.test(lower)) {
    const rM = lower.match(/radius\s*=?\s*(\d+(?:\.\d+)?)/i) || lower.match(/r\s*=\s*(\d+(?:\.\d+)?)/i);
    const cM = lower.match(/\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/);
    const r = rM ? Number(rM[1]) : 3;
    const h = cM ? Number(cM[1]) : 0;
    const k = cM ? Number(cM[2]) : 0;
    const pad = r * 1.4;
    return {
      prompt,
      title: `Circle (r=${r}, center (${h},${k}))`,
      dimension: '2d',
      expressions: [
        { expr: `${h} + ${r}*cos(u); ${k} + ${r}*sin(u)`, color: '#38bdf8', label: `r=${r}`, kind: 'parametric2d' },
      ],
      xRange: [h - pad, h + pad],
      yRange: [k - pad, k + pad],
    };
  }

  if (/\bparabola\b/i.test(lower)) {
    const cM = lower.match(/\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/);
    const h = cM ? Number(cM[1]) : 0;
    const k = cM ? Number(cM[2]) : 0;
    return {
      prompt,
      title: `Parabola (vertex (${h},${k}))`,
      dimension: '2d',
      expressions: [{ expr: `(x - (${h}))^2 + (${k})`, color: '#38bdf8', label: `(x-${h})²+${k}`, kind: 'explicit2d' }],
      xRange: [h - 5, h + 5],
      yRange: [k - 2, k + 12],
    };
  }

  if (/\bline\b/i.test(lower) && /\bslope\b/i.test(lower)) {
    const mM = lower.match(/slope\s*=?\s*(-?\d+(?:\.\d+)?)/i);
    const bM = lower.match(/intercept\s*=?\s*(-?\d+(?:\.\d+)?)/i);
    const m = mM ? Number(mM[1]) : 1;
    const b = bM ? Number(bM[1]) : 0;
    return {
      prompt,
      title: `Line (y = ${m}x + ${b})`,
      dimension: '2d',
      expressions: [{ expr: `${m}*x + (${b})`, color: '#38bdf8', label: `y=${m}x+${b}`, kind: 'explicit2d' }],
      xRange: [-8, 8],
      yRange: [-8 + b, 8 + b],
    };
  }

  // 5. Direct algebraic / LaTeX expressions (supports multi-line or semicolon-separated)
  const parts = cleaned
    .split(/[\n;]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return null;

  const expressions: GraphExpression[] = [];
  let is3d = false;
  let animated = false;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const color = COLORS[i % COLORS.length];

    // Parametric (x(t), y(t))
    const paramMatch = part.match(/^\(\s*([^,]+)\s*,\s*([^)]+)\s*\)$/);
    if (paramMatch) {
      const fx = compileMathFn(paramMatch[1], ['u', 't']);
      const fy = compileMathFn(paramMatch[2], ['u', 't']);
      if (fx && fy) {
        expressions.push({
          expr: `${paramMatch[1]}; ${paramMatch[2]}`,
          color,
          label: part,
          kind: 'parametric2d',
        });
        continue;
      }
    }

    // Polar r = f(theta)
    const polarMatch = part.match(/^r\s*(?:\([^)]+\))?\s*=\s*(.+)$/i);
    if (polarMatch) {
      const fn = compileMathFn(polarMatch[1], ['theta', 't']);
      if (fn) {
        if (/\bt\b/.test(normalizeMathExpr(polarMatch[1]))) animated = true;
        expressions.push({ expr: polarMatch[1], color, label: part, kind: 'polar' });
        continue;
      }
    }

    // 3D surface z = f(x, y) or f(x, y) = ...
    const surfaceMatch = part.match(/^(?:z|f\s*\(\s*x\s*,\s*y(?:\s*,\s*t)?\s*\))\s*=\s*(.+)$/i);
    if (surfaceMatch) {
      const fn = compileMathFn(surfaceMatch[1], ['x', 'y', 't']);
      if (fn) {
        is3d = true;
        if (/\bt\b/.test(normalizeMathExpr(surfaceMatch[1]))) animated = true;
        expressions.push({ expr: surfaceMatch[1], color, label: part, kind: 'surface3d' });
        continue;
      }
    }

    // Explicit 2D y = ... or f(x) = ... or bare expression
    const rhs = part.replace(/^(?:y|f\s*\(\s*x(?:\s*,\s*t)?\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*=\s*/i, '').trim();

    // If bare expression uses both x and y, promote to 3D surface automatically!
    const normRhs = normalizeMathExpr(rhs);
    if (/\bx\b/.test(normRhs) && /\by\b/.test(normRhs)) {
      const fn3d = compileMathFn(rhs, ['x', 'y', 't']);
      if (fn3d) {
        is3d = true;
        if (/\bt\b/.test(normRhs)) animated = true;
        expressions.push({ expr: rhs, color, label: `z = ${rhs}`, kind: 'surface3d' });
        continue;
      }
    }

    const fn2d = compileMathFn(rhs, ['x', 't']);
    if (fn2d) {
      // Avoid interpreting plain single numbers or bare words like "a" or "5" as graphs unless = is present
      const hasVarOrOp = /[+\-*/^()]/.test(normRhs) || /\b(?:x|theta)\b/.test(normRhs) || /=/.test(part);
      if (!hasVarOrOp) continue;
      if (/\btheta\b/.test(normRhs)) {
        expressions.push({ expr: rhs, color, label: `r = ${rhs}`, kind: 'polar' });
      } else {
        if (/\bt\b/.test(normRhs)) animated = true;
        expressions.push({ expr: rhs, color, label: part, kind: 'explicit2d' });
      }
    }
  }

  if (expressions.length === 0) return null;

  return {
    prompt,
    title: expressions[0].label || cleaned.slice(0, 36),
    dimension: is3d ? '3d' : '2d',
    expressions,
    xRange: is3d ? [-5, 5] : [-8, 8],
    yRange: is3d ? [-5, 5] : [-6, 6],
    zRange: is3d ? [-4, 4] : undefined,
    animated,
    notes: is3d ? 'Drag to orbit 3D surface' : undefined,
  };
}
