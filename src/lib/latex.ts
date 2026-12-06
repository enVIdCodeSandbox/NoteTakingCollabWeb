import katex from 'katex';

export interface LatexSnippet {
  label: string;
  latex: string;
  preview: string;
  keywords?: string[];
  category?: string;
}

export const LATEX_CATEGORIES: Record<string, LatexSnippet[]> = {
  Calculus: [
    { label: 'Derivative', latex: String.raw`\frac{d}{dx}\left( f(x) \right)`, preview: String.raw`\frac{d}{dx}f`, keywords: ['deriv', 'derivative', 'ddx', 'diff'] },
    { label: 'Partial Deriv.', latex: String.raw`\frac{\partial f}{\partial x}`, preview: String.raw`\frac{\partial f}{\partial x}`, keywords: ['partial', 'pdv', 'del'] },
    { label: 'Definite Integral', latex: String.raw`\int_{a}^{b} f(x)\,dx`, preview: String.raw`\int_a^b f\,dx`, keywords: ['int', 'integral', 'integrate'] },
    { label: 'Double Integral', latex: String.raw`\iint_{D} f(x,y)\,dA`, preview: String.raw`\iint_D f\,dA`, keywords: ['iint', 'double', 'surface', 'integral'] },
    { label: 'Line Integral', latex: String.raw`\oint_{C} \mathbf{F}\cdot d\mathbf{r}`, preview: String.raw`\oint_C \mathbf{F}\cdot d\mathbf{r}`, keywords: ['oint', 'contour', 'line', 'circulation'] },
    { label: 'Limit', latex: String.raw`\lim_{x \to \infty} \left(1 + \frac{1}{x}\right)^x = e`, preview: String.raw`\lim_{x\to\infty}`, keywords: ['lim', 'limit', 'infinity'] },
    { label: 'Taylor Series', latex: String.raw`\sum_{n=0}^{\infty} \frac{f^{(n)}(a)}{n!}(x-a)^n`, preview: String.raw`\sum_{n=0}^\infty`, keywords: ['taylor', 'series', 'sum', 'maclaurin'] },
    { label: 'Fourier Transform', latex: String.raw`\hat{f}(\xi) = \int_{-\infty}^{\infty} f(x)e^{-2\pi i x\xi}\,dx`, preview: String.raw`\hat{f}(\xi)=\int f(x)e^{-2\pi ix\xi}dx`, keywords: ['fourier', 'transform', 'spectrum'] },
    { label: 'Gradient / Del', latex: String.raw`\nabla f = \left(\frac{\partial f}{\partial x}, \frac{\partial f}{\partial y}, \frac{\partial f}{\partial z}\right)`, preview: String.raw`\nabla f`, keywords: ['grad', 'gradient', 'nabla', 'del'] },
    { label: 'Divergence', latex: String.raw`\nabla \cdot \mathbf{F}`, preview: String.raw`\nabla\cdot\mathbf{F}`, keywords: ['div', 'divergence', 'nabla'] },
    { label: 'Curl', latex: String.raw`\nabla \times \mathbf{F}`, preview: String.raw`\nabla\times\mathbf{F}`, keywords: ['curl', 'cross', 'nabla'] },
    { label: 'Fund. Thm. Calc', latex: String.raw`\frac{d}{dx}\int_{a}^{x} f(t)\,dt = f(x), \quad \int_{a}^{b} f'(x)\,dx = f(b) - f(a)`, preview: String.raw`\int_a^b f'(x)dx=f(b)-f(a)`, keywords: ['ftc', 'fundamental', 'calculus'] },
    { label: 'Integration by Parts', latex: String.raw`\int u\,dv = uv - \int v\,du`, preview: String.raw`\int u\,dv = uv - \int v\,du`, keywords: ['ibp', 'parts', 'integral'] },
    { label: "L'Hôpital's Rule", latex: String.raw`\lim_{x \to c} \frac{f(x)}{g(x)} = \lim_{x \to c} \frac{f'(x)}{g'(x)}`, preview: String.raw`\lim \frac{f}{g}=\lim\frac{f'}{g'}`, keywords: ['lhopital', 'limit', 'indeterminate'] },
    { label: 'Arc Length', latex: String.raw`L = \int_{a}^{b} \sqrt{1 + \left(\frac{dy}{dx}\right)^2}\,dx`, preview: String.raw`L=\int_a^b \sqrt{1+(y')^2}dx`, keywords: ['arc', 'length', 'curve'] },
    { label: 'Polar Area', latex: String.raw`A = \frac{1}{2}\int_{\alpha}^{\beta} [r(\theta)]^2\,d\theta`, preview: String.raw`A=\frac{1}{2}\int r^2 d\theta`, keywords: ['polar', 'area', 'theta'] },
    { label: "Green's Theorem", latex: String.raw`\oint_{C} (P\,dx + Q\,dy) = \iint_{D} \left(\frac{\partial Q}{\partial x} - \frac{\partial P}{\partial y}\right)\,dA`, preview: String.raw`\oint_C Pdx+Qdy=\iint(Q_x-P_y)dA`, keywords: ['green', 'greens', 'calc3', 'circulation'] },
    { label: "Stokes' Theorem", latex: String.raw`\oint_{\partial S} \mathbf{F}\cdot d\mathbf{r} = \iint_{S} (\nabla \times \mathbf{F})\cdot d\mathbf{S}`, preview: String.raw`\oint \mathbf{F}\cdot d\mathbf{r}=\iint(\nabla\times\mathbf{F})\cdot d\mathbf{S}`, keywords: ['stokes', 'curl', 'calc3'] },
    { label: 'Divergence Thm.', latex: String.raw`\iint_{\partial V} \mathbf{F}\cdot d\mathbf{S} = \iiint_{V} (\nabla \cdot \mathbf{F})\,dV`, preview: String.raw`\iint \mathbf{F}\cdot d\mathbf{S}=\iiint(\nabla\cdot\mathbf{F})dV`, keywords: ['divergence', 'gauss', 'flux', 'calc3'] },
  ],
  'Linear Algebra': [
    { label: '2x2 Matrix', latex: String.raw`\begin{bmatrix} a & b \\ c & d \end{bmatrix}`, preview: String.raw`\begin{bmatrix}a&b\\c&d\end{bmatrix}`, keywords: ['matrix', 'mat', 'bmatrix', '2x2'] },
    { label: '3x3 Matrix', latex: String.raw`\begin{bmatrix} a_{11} & a_{12} & a_{13} \\ a_{21} & a_{22} & a_{23} \\ a_{31} & a_{32} & a_{33} \end{bmatrix}`, preview: String.raw`3\times 3`, keywords: ['matrix', 'mat3', '3x3'] },
    { label: 'Column Vector', latex: String.raw`\mathbf{v} = \begin{pmatrix} x \\ y \\ z \end{pmatrix}`, preview: String.raw`\begin{pmatrix}x\\y\end{pmatrix}`, keywords: ['vector', 'vec', 'column'] },
    { label: 'Determinant', latex: String.raw`\det(A) = \begin{vmatrix} a & b \\ c & d \end{vmatrix} = ad - bc`, preview: String.raw`\det(A)`, keywords: ['det', 'determinant'] },
    { label: 'Eigenvalue Eq.', latex: String.raw`A\mathbf{v} = \lambda\mathbf{v}, \quad \det(A - \lambda I) = 0`, preview: String.raw`A\mathbf{v}=\lambda\mathbf{v}`, keywords: ['eigen', 'eigenvalue', 'eigenvector', 'lambda'] },
    { label: 'SVD', latex: String.raw`A = U \Sigma V^{T}`, preview: String.raw`U\Sigma V^T`, keywords: ['svd', 'singular', 'decomposition'] },
    { label: 'Gram-Schmidt', latex: String.raw`\mathbf{u}_k = \mathbf{v}_k - \sum_{j=1}^{k-1} \frac{\langle \mathbf{v}_k, \mathbf{u}_j\rangle}{\langle \mathbf{u}_j, \mathbf{u}_j\rangle}\mathbf{u}_j`, preview: String.raw`\mathbf{u}_k=\mathbf{v}_k-\sum\mathrm{proj}`, keywords: ['gram', 'schmidt', 'orthogonal', 'projection'] },
    { label: 'Least Squares', latex: String.raw`A^T A \hat{\mathbf{x}} = A^T \mathbf{b}`, preview: String.raw`A^TA\hat{\mathbf{x}}=A^T\mathbf{b}`, keywords: ['least', 'squares', 'normal', 'projection'] },
    { label: 'Rank-Nullity', latex: String.raw`\mathrm{rank}(A) + \mathrm{nullity}(A) = n`, preview: String.raw`\mathrm{rank}(A)+\dim\ker(A)=n`, keywords: ['rank', 'nullity', 'kernel', 'dimension'] },
    { label: 'Inner Product', latex: String.raw`\langle \mathbf{u}, \mathbf{v} \rangle = \sum_{i=1}^{n} u_i \overline{v_i}`, preview: String.raw`\langle u, v\rangle`, keywords: ['inner', 'dot', 'product'] },
    { label: 'Norm', latex: String.raw`\|\mathbf{x}\|_2 = \sqrt{\sum_{i=1}^{n} |x_i|^2}`, preview: String.raw`\|\mathbf{x}\|_2`, keywords: ['norm', 'magnitude', 'length'] },
    { label: 'System of Eqs', latex: String.raw`\begin{cases} 2x + 3y = 7 \\ x - y = 1 \end{cases}`, preview: String.raw`\{a, b`, keywords: ['cases', 'system', 'piecewise'] },
  ],
  'Physics & Quantum': [
    { label: 'Schrödinger Eq.', latex: String.raw`i\hbar\frac{\partial \Psi}{\partial t} = \hat{H}\Psi = \left(-\frac{\hbar^2}{2m}\nabla^2 + V(\mathbf{r})\right)\Psi`, preview: String.raw`i\hbar\partial_t\Psi=\hat{H}\Psi`, keywords: ['schrodinger', 'quantum', 'hamiltonian', 'wavefunction', 'psi'] },
    { label: 'Dirac Bra-Ket', latex: String.raw`\langle \phi | \hat{A} | \psi \rangle = \int \phi^*(x)\hat{A}\psi(x)\,dx`, preview: String.raw`\langle\phi|\hat{A}|\psi\rangle`, keywords: ['bra', 'ket', 'braket', 'dirac', 'expectation'] },
    { label: 'Heisenberg Uncertainty', latex: String.raw`\Delta x \, \Delta p \ge \frac{\hbar}{2}`, preview: String.raw`\Delta x\Delta p \ge \frac{\hbar}{2}`, keywords: ['heisenberg', 'uncertainty', 'hbar'] },
    { label: 'Maxwell Equations', latex: String.raw`\nabla \cdot \mathbf{E} = \frac{\rho}{\varepsilon_0}, \quad \nabla \times \mathbf{B} = \mu_0\mathbf{J} + \mu_0\varepsilon_0\frac{\partial \mathbf{E}}{\partial t}`, preview: String.raw`\nabla\cdot\mathbf{E}=\frac{\rho}{\varepsilon_0}`, keywords: ['maxwell', 'electromagnetism', 'gauss', 'ampere', 'faraday'] },
    { label: "Gauss's Law (E&M)", latex: String.raw`\Phi_E = \oint \mathbf{E}\cdot d\mathbf{A} = \frac{Q_{\mathrm{enc}}}{\varepsilon_0}`, preview: String.raw`\oint \mathbf{E}\cdot d\mathbf{A}=\frac{Q}{\varepsilon_0}`, keywords: ['gauss', 'flux', 'electric', 'em'] },
    { label: "Faraday's Law", latex: String.raw`\mathcal{E} = \oint \mathbf{E}\cdot d\mathbf{l} = -\frac{d\Phi_B}{dt}`, preview: String.raw`\mathcal{E}=-\frac{d\Phi_B}{dt}`, keywords: ['faraday', 'lenz', 'emf', 'induction', 'em'] },
    { label: 'Lorentz Force', latex: String.raw`\mathbf{F} = q(\mathbf{E} + \mathbf{v} \times \mathbf{B})`, preview: String.raw`\mathbf{F}=q(\mathbf{E}+\mathbf{v}\times\mathbf{B})`, keywords: ['lorentz', 'force', 'magnetic', 'em'] },
    { label: 'Biot-Savart Law', latex: String.raw`d\mathbf{B} = \frac{\mu_0 I}{4\pi}\frac{d\mathbf{l} \times \hat{\mathbf{r}}}{r^2}`, preview: String.raw`d\mathbf{B}=\frac{\mu_0 I}{4\pi}\frac{d\mathbf{l}\times\hat{r}}{r^2}`, keywords: ['biot', 'savart', 'magnetic', 'current', 'em'] },
    { label: 'RLC Impedance', latex: String.raw`Z = \sqrt{R^2 + \left(\omega L - \frac{1}{\omega C}\right)^2}, \quad \omega_0 = \frac{1}{\sqrt{LC}}`, preview: String.raw`Z=\sqrt{R^2+(X_L-X_C)^2}`, keywords: ['rlc', 'impedance', 'resonance', 'circuit', 'em'] },
    { label: 'Torque & Inertia', latex: String.raw`\boldsymbol{\tau} = \mathbf{r} \times \mathbf{F} = I\boldsymbol{\alpha}, \quad \mathbf{L} = \mathbf{r} \times \mathbf{p} = I\boldsymbol{\omega}`, preview: String.raw`\tau=r\times F=I\alpha`, keywords: ['torque', 'inertia', 'angular', 'mechanics', 'rotation'] },
    { label: 'Work-Energy Thm.', latex: String.raw`W_{\mathrm{net}} = \int \mathbf{F}\cdot d\mathbf{r} = \Delta K = \frac{1}{2}mv_f^2 - \frac{1}{2}mv_i^2`, preview: String.raw`W=\int \mathbf{F}\cdot d\mathbf{r}=\Delta K`, keywords: ['work', 'energy', 'kinetic', 'mechanics'] },
    { label: 'Euler-Lagrange', latex: String.raw`\frac{d}{dt}\left(\frac{\partial \mathcal{L}}{\partial \dot{q}_i}\right) - \frac{\partial \mathcal{L}}{\partial q_i} = 0`, preview: String.raw`\frac{d}{dt}\frac{\partial\mathcal{L}}{\partial\dot{q}}`, keywords: ['euler', 'lagrange', 'lagrangian', 'mechanics'] },
    { label: 'Navier-Stokes', latex: String.raw`\rho\left(\frac{\partial \mathbf{u}}{\partial t} + \mathbf{u}\cdot\nabla\mathbf{u}\right) = -\nabla p + \mu\nabla^2\mathbf{u} + \mathbf{f}`, preview: String.raw`\rho(\partial_t\mathbf{u}+\mathbf{u}\cdot\nabla\mathbf{u})=-\nabla p`, keywords: ['navier', 'stokes', 'fluid', 'viscosity'] },
    { label: 'Relativity / Lorentz', latex: String.raw`\gamma = \frac{1}{\sqrt{1 - v^2/c^2}}, \quad E^2 = (pc)^2 + (mc^2)^2`, preview: String.raw`E^2=(pc)^2+(mc^2)^2`, keywords: ['lorentz', 'relativity', 'einstein', 'energy', 'gamma'] },
    { label: 'Newton 2nd Law', latex: String.raw`\sum \mathbf{F} = \frac{d\mathbf{p}}{dt} = m\mathbf{a}`, preview: String.raw`\sum\mathbf{F}=m\mathbf{a}`, keywords: ['newton', 'force', 'momentum'] },
    { label: 'Wave Equation', latex: String.raw`\frac{\partial^2 u}{\partial t^2} = c^2 \nabla^2 u`, preview: String.raw`\partial_{tt}u=c^2\nabla^2 u`, keywords: ['wave', 'pde', 'laplacian'] },
    { label: 'Boltzmann Dist.', latex: String.raw`P_i = \frac{e^{-E_i / k_B T}}{Z}, \quad Z = \sum_j e^{-E_j / k_B T}`, preview: String.raw`e^{-E/k_BT}/Z`, keywords: ['boltzmann', 'partition', 'statmech', 'thermodynamics'] },
  ],
  'Chemistry & Bio': [
    { label: 'Equilibrium', latex: String.raw`\mathrm{a\,A + b\,B \rightleftharpoons c\,C + d\,D}`, preview: String.raw`\mathrm{A+B\rightleftharpoons C}`, keywords: ['equilibrium', 'reaction', 'reversible', 'chem'] },
    { label: 'Arrhenius Eq.', latex: String.raw`k = A e^{-E_a / (RT)}`, preview: String.raw`k=Ae^{-E_a/RT}`, keywords: ['arrhenius', 'kinetics', 'activation', 'rate'] },
    { label: 'Gibbs Free Energy', latex: String.raw`\Delta G^\circ = \Delta H^\circ - T\Delta S^\circ = -RT\ln K`, preview: String.raw`\Delta G = \Delta H - T\Delta S`, keywords: ['gibbs', 'enthalpy', 'entropy', 'thermo'] },
    { label: 'Ideal Gas Law', latex: String.raw`PV = nRT`, preview: String.raw`PV=nRT`, keywords: ['ideal', 'gas', 'pv', 'pressure'] },
    { label: 'Henderson-Hasselbalch', latex: String.raw`\mathrm{pH} = \mathrm{p}K_a + \log_{10}\left(\frac{[\mathrm{A^-}]}{[\mathrm{HA}]}\right)`, preview: String.raw`\mathrm{pH}=\mathrm{p}K_a+\log`, keywords: ['ph', 'acid', 'buffer', 'henderson', 'pka'] },
    { label: 'Michaelis-Menten', latex: String.raw`v = \frac{V_{\max}[S]}{K_m + [S]}`, preview: String.raw`v=\frac{V_{\max}[S]}{K_m+[S]}`, keywords: ['michaelis', 'menten', 'enzyme', 'bio'] },
    { label: 'Lotka-Volterra', latex: String.raw`\frac{dx}{dt} = \alpha x - \beta xy, \quad \frac{dy}{dt} = \delta xy - \gamma y`, preview: String.raw`\dot{x}=\alpha x-\beta xy`, keywords: ['lotka', 'volterra', 'predator', 'prey', 'ecology'] },
    { label: 'Nernst Equation', latex: String.raw`E = E^\circ - \frac{RT}{nF}\ln Q`, preview: String.raw`E=E^\circ-\frac{RT}{nF}\ln Q`, keywords: ['nernst', 'electrochem', 'potential', 'membrane'] },
  ],
};

// Individual symbols for live symbol recommendation popup
const SYMBOL_RECOMMENDATIONS: LatexSnippet[] = [
  { label: 'Alpha', latex: String.raw`\alpha`, preview: String.raw`\alpha`, keywords: ['alpha'] },
  { label: 'Beta', latex: String.raw`\beta`, preview: String.raw`\beta`, keywords: ['beta'] },
  { label: 'Gamma', latex: String.raw`\gamma`, preview: String.raw`\gamma`, keywords: ['gamma'] },
  { label: 'Delta (Δ)', latex: String.raw`\Delta`, preview: String.raw`\Delta`, keywords: ['delta', 'change'] },
  { label: 'delta (δ)', latex: String.raw`\delta`, preview: String.raw`\delta`, keywords: ['delta'] },
  { label: 'Epsilon', latex: String.raw`\varepsilon`, preview: String.raw`\varepsilon`, keywords: ['epsilon', 'eps'] },
  { label: 'Theta', latex: String.raw`\theta`, preview: String.raw`\theta`, keywords: ['theta', 'angle'] },
  { label: 'Lambda', latex: String.raw`\lambda`, preview: String.raw`\lambda`, keywords: ['lambda', 'wavelength', 'eigen'] },
  { label: 'Mu', latex: String.raw`\mu`, preview: String.raw`\mu`, keywords: ['mu', 'micro', 'friction'] },
  { label: 'Pi', latex: String.raw`\pi`, preview: String.raw`\pi`, keywords: ['pi'] },
  { label: 'Rho', latex: String.raw`\rho`, preview: String.raw`\rho`, keywords: ['rho', 'density'] },
  { label: 'Sigma (Σ)', latex: String.raw`\sum_{i=1}^{n}`, preview: String.raw`\sum_{i=1}^n`, keywords: ['sigma', 'sum', 'summation'] },
  { label: 'sigma (σ)', latex: String.raw`\sigma`, preview: String.raw`\sigma`, keywords: ['sigma', 'std'] },
  { label: 'Phi (φ)', latex: String.raw`\phi`, preview: String.raw`\phi`, keywords: ['phi', 'phase'] },
  { label: 'Psi (ψ)', latex: String.raw`\psi`, preview: String.raw`\psi`, keywords: ['psi', 'wavefunction'] },
  { label: 'Omega (Ω)', latex: String.raw`\Omega`, preview: String.raw`\Omega`, keywords: ['omega', 'ohm'] },
  { label: 'omega (ω)', latex: String.raw`\omega`, preview: String.raw`\omega`, keywords: ['omega', 'angular'] },
  { label: 'Reduced Planck (ħ)', latex: String.raw`\hbar`, preview: String.raw`\hbar`, keywords: ['hbar', 'planck'] },
  { label: 'Infinity (∞)', latex: String.raw`\infty`, preview: String.raw`\infty`, keywords: ['inf', 'infinity'] },
  { label: 'Square Root', latex: String.raw`\sqrt{x}`, preview: String.raw`\sqrt{x}`, keywords: ['sqrt', 'root'] },
  { label: 'Fraction', latex: String.raw`\frac{a}{b}`, preview: String.raw`\frac{a}{b}`, keywords: ['frac', 'fraction', 'divide'] },
  { label: 'Plus/Minus (±)', latex: String.raw`\pm`, preview: String.raw`\pm`, keywords: ['pm', 'plusminus'] },
  { label: 'Approx (≈)', latex: String.raw`\approx`, preview: String.raw`\approx`, keywords: ['approx', 'about'] },
  { label: 'Proportional (∝)', latex: String.raw`\propto`, preview: String.raw`\propto`, keywords: ['propto', 'proportional'] },
  { label: 'Reversible Arrow (⇌)', latex: String.raw`\rightleftharpoons`, preview: String.raw`\rightleftharpoons`, keywords: ['equilibrium', 'reversible', 'arrow'] },
  { label: 'Implies (⇒)', latex: String.raw`\implies`, preview: String.raw`\implies`, keywords: ['implies', 'arrow'] },
  { label: 'Vector Arrow', latex: String.raw`\vec{v}`, preview: String.raw`\vec{v}`, keywords: ['vec', 'vector'] },
  { label: 'Hat Operator', latex: String.raw`\hat{H}`, preview: String.raw`\hat{H}`, keywords: ['hat', 'operator'] },
];

export function getLatexRecommendations(queryToken: string, limit = 7): LatexSnippet[] {
  const q = queryToken.trim().toLowerCase().replace(/^\\/, '');
  if (q.length < 2) return [];

  const all: LatexSnippet[] = [
    ...SYMBOL_RECOMMENDATIONS,
    ...Object.entries(LATEX_CATEGORIES).flatMap(([cat, items]) =>
      items.map((it) => ({ ...it, category: cat }))
    ),
  ];

  const scored = all
    .map((item) => {
      const lbl = item.label.toLowerCase();
      const kws = (item.keywords || []).map((k) => k.toLowerCase());
      const ltx = item.latex.toLowerCase();
      let score = 0;
      if (kws.some((k) => k === q) || lbl === q) score = 100;
      else if (kws.some((k) => k.startsWith(q)) || lbl.startsWith(q)) score = 70;
      else if (kws.some((k) => k.includes(q)) || lbl.includes(q)) score = 45;
      else if (ltx.includes(q)) score = 20;
      return { item, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const seen = new Set<string>();
  const out: LatexSnippet[] = [];
  for (const s of scored) {
    if (seen.has(s.item.latex)) continue;
    seen.add(s.item.latex);
    out.push(s.item);
    if (out.length >= limit) break;
  }
  return out;
}

const SYMBOL_KEYWORD_LIST = [
  'alpha',
  'beta',
  'gamma',
  'delta',
  'epsilon',
  'varepsilon',
  'zeta',
  'eta',
  'theta',
  'vartheta',
  'iota',
  'kappa',
  'lambda',
  'mu',
  'nu',
  'xi',
  'pi',
  'rho',
  'sigma',
  'tau',
  'upsilon',
  'phi',
  'varphi',
  'chi',
  'psi',
  'omega',
  'Gamma',
  'Delta',
  'Theta',
  'Lambda',
  'Xi',
  'Pi',
  'Sigma',
  'Phi',
  'Psi',
  'Omega',
  'hbar',
  'nabla',
  'partial',
  'times',
  'cdot',
  'pm',
  'mp',
  'approx',
  'propto',
  'equiv',
  'emptyset',
  'forall',
  'exists',
].join('|');

const FUNC_KEYWORD_LIST =
  'sin|cos|tan|csc|sec|cot|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|lim|det';

/**
 * Expands typed math keywords & operator shorthands into LaTeX symbols.
 * When `finalize` is false (live typing), word keywords only expand once followed by a
 * delimiter (space, operator, comma, parens) so partial words like "infinity" are never interrupted.
 * When `finalize` is true (on blur/Tab or final save), trailing keywords at end-of-string also expand.
 */
export function expandMathKeywords(input: string, finalize = false): string {
  let out = input;

  // Immediate multi-character operator shorthands & sqrt(...)
  const immediateRules: [RegExp, string][] = [
    [/(?<!\\)\bsqrt\(([^()]+)\)/g, '\\sqrt{$1}'],
    [/<=>/g, '\\iff '],
    [/=>/g, '\\implies '],
    [/->/g, '\\to '],
    [/<=/g, '\\le '],
    [/>=/g, '\\ge '],
    [/!=/g, '\\neq '],
    [/\+-/g, '\\pm '],
  ];
  for (const [re, rep] of immediateRules) {
    out = out.replace(re, rep);
  }

  const boundary = finalize ? '(?=$|[\\s+\\-*/=(),.^_\\[\\]|&\\\\])' : '(?=[\\s+\\-*/=(),.^_\\[\\]|&])';
  const wordRules: [RegExp, string][] = [
    [new RegExp(`(?<!\\\\)\\b(?:infinity|inf)\\b${boundary}`, 'g'), '\\infty'],
    [new RegExp(`(?<!\\\\)\\b(?:degree|deg)\\b${boundary}`, 'g'), '^\\circ'],
    [new RegExp(`(?<!\\\\)\\b(${SYMBOL_KEYWORD_LIST})\\b${boundary}`, 'g'), '\\$1'],
    [new RegExp(`(?<!\\\\)\\b(${FUNC_KEYWORD_LIST})\\b(?=\\s*[\\(\\^_])`, 'g'), '\\$1'],
  ];
  for (const [re, rep] of wordRules) {
    out = out.replace(re, rep);
  }
  return out;
}

export function autoFormatLatex(input: string): string {
  return expandMathKeywords(input, true);
}

export const DESMOS_SPECIAL_SYMBOLS: { label: string; latex: string; insert: string; cursorOffset?: number }[] = [
  { label: 'Fraction', latex: String.raw`\frac{a}{b}`, insert: String.raw`\frac{}{}`, cursorOffset: -3 },
  { label: 'Root √', latex: String.raw`\sqrt{x}`, insert: String.raw`\sqrt{}`, cursorOffset: -1 },
  { label: 'Power x²', latex: 'x^n', insert: '^{}', cursorOffset: -1 },
  { label: 'Sub xₙ', latex: 'x_n', insert: '_{}', cursorOffset: -1 },
  { label: 'Integral', latex: String.raw`\int`, insert: String.raw`\int_{}^{} `, cursorOffset: -5 },
  { label: 'Double ∫∫', latex: String.raw`\iint`, insert: String.raw`\iint_{} `, cursorOffset: -2 },
  { label: 'Contour ∮', latex: String.raw`\oint`, insert: String.raw`\oint_{} `, cursorOffset: -2 },
  { label: 'Sum Σ', latex: String.raw`\sum`, insert: String.raw`\sum_{n=0}^{\infty} ` },
  { label: 'Limit', latex: String.raw`\lim`, insert: String.raw`\lim_{x \to \infty} ` },
  { label: 'Matrix', latex: String.raw`\begin{bmatrix}a&b\\c&d\end{bmatrix}`, insert: String.raw`\begin{bmatrix} a & b \\ c & d \end{bmatrix}` },
  { label: 'α', latex: String.raw`\alpha`, insert: String.raw`\alpha ` },
  { label: 'β', latex: String.raw`\beta`, insert: String.raw`\beta ` },
  { label: 'γ', latex: String.raw`\gamma`, insert: String.raw`\gamma ` },
  { label: 'δ', latex: String.raw`\delta`, insert: String.raw`\delta ` },
  { label: 'ε', latex: String.raw`\varepsilon`, insert: String.raw`\varepsilon ` },
  { label: 'θ', latex: String.raw`\theta`, insert: String.raw`\theta ` },
  { label: 'λ', latex: String.raw`\lambda`, insert: String.raw`\lambda ` },
  { label: 'μ', latex: String.raw`\mu`, insert: String.raw`\mu ` },
  { label: 'π', latex: String.raw`\pi`, insert: String.raw`\pi ` },
  { label: 'ρ', latex: String.raw`\rho`, insert: String.raw`\rho ` },
  { label: 'σ', latex: String.raw`\sigma`, insert: String.raw`\sigma ` },
  { label: 'φ', latex: String.raw`\phi`, insert: String.raw`\phi ` },
  { label: 'ψ', latex: String.raw`\psi`, insert: String.raw`\psi ` },
  { label: 'ω', latex: String.raw`\omega`, insert: String.raw`\omega ` },
  { label: 'Δ', latex: String.raw`\Delta`, insert: String.raw`\Delta ` },
  { label: 'Ω', latex: String.raw`\Omega`, insert: String.raw`\Omega ` },
  { label: '∂', latex: String.raw`\partial`, insert: String.raw`\partial ` },
  { label: '∇', latex: String.raw`\nabla`, insert: String.raw`\nabla ` },
  { label: 'ħ', latex: String.raw`\hbar`, insert: String.raw`\hbar ` },
  { label: '∞', latex: String.raw`\infty`, insert: String.raw`\infty ` },
  { label: '±', latex: String.raw`\pm`, insert: String.raw`\pm ` },
  { label: '×', latex: String.raw`\times`, insert: String.raw`\times ` },
  { label: '·', latex: String.raw`\cdot`, insert: String.raw`\cdot ` },
  { label: '≤', latex: String.raw`\le`, insert: String.raw`\le ` },
  { label: '≥', latex: String.raw`\ge`, insert: String.raw`\ge ` },
  { label: '≠', latex: String.raw`\neq`, insert: String.raw`\neq ` },
  { label: '→', latex: String.raw`\to`, insert: String.raw`\to ` },
  { label: 'vec', latex: String.raw`\vec{v}`, insert: String.raw`\vec{}`, cursorOffset: -1 },
];

const DESMOS_INSTANT_SYMBOLS = [
  'alpha',
  'beta',
  'gamma',
  'delta',
  'epsilon',
  'varepsilon',
  'zeta',
  'eta',
  'theta',
  'vartheta',
  'iota',
  'kappa',
  'lambda',
  'mu',
  'nu',
  'xi',
  'pi',
  'rho',
  'sigma',
  'tau',
  'upsilon',
  'phi',
  'varphi',
  'chi',
  'psi',
  'omega',
  'Gamma',
  'Delta',
  'Theta',
  'Lambda',
  'Xi',
  'Pi',
  'Sigma',
  'Phi',
  'Psi',
  'Omega',
  'hbar',
  'nabla',
  'partial',
  'times',
  'cdot',
  'approx',
  'propto',
  'equiv',
].join('|');

/**
 * Desmos-style live equation formatting:
 * - Typing `/` after a term converts `num/` -> `\frac{num}{}` with cursor inside denominator `{|}`
 * - Typing `sqrt` converts immediately to `\sqrt{}` with cursor inside `{|}`
 * - Greek/physics names (`alpha`, `theta`, `pi`, `partial`, `nabla`, `hbar`, `infty`, `->`, `<=`, etc.)
 *   expand automatically without interrupting prefixes like `in` inside `sin`.
 */
export function formatDesmosInput(raw: string, cursorPos: number): { value: string; cursor: number } {
  let before = raw.slice(0, cursorPos);
  const after = raw.slice(cursorPos);

  // 1. Typing `/` right after a numerator expression -> \frac{num}{}
  const fracMatch = before.match(/(?<!\\)(?:^|([\s=+\-(,;]))(\([^()]+\)|\\partial\s+[a-zA-Z]+|\\[a-zA-Z]+(?:\^[a-zA-Z0-9])?|[a-zA-Z0-9_]+(?:\^[a-zA-Z0-9{}]+)?)\/$/);
  if (fracMatch) {
    const prefix = fracMatch[1] || '';
    const rawNum = fracMatch[2];
    const cleanNum =
      rawNum.startsWith('(') && rawNum.endsWith(')') ? rawNum.slice(1, -1) : rawNum;
    const matchStart = before.length - fracMatch[0].length;
    const nextBefore = before.slice(0, matchStart) + prefix + `\\frac{${cleanNum}}{`;
    const nextAfter = '}' + after;
    return { value: nextBefore + nextAfter, cursor: nextBefore.length };
  }

  // 2. Typing `sqrt` -> \sqrt{}
  if (/(?<!\\)\bsqrt$/.test(before)) {
    const nextBefore = before.slice(0, -4) + '\\sqrt{';
    const nextAfter = '}' + after;
    return { value: nextBefore + nextAfter, cursor: nextBefore.length };
  }

  // 3. Immediate `infinity` / `infty` / `integral`
  if (/(?<!\\)\b(?:infinity|infty)$/.test(before)) {
    before = before.replace(/(?<!\\)\b(?:infinity|infty)$/, '\\infty ');
    return { value: before + after, cursor: before.length };
  }
  if (/(?<!\\)\bintegral$/.test(before)) {
    before = before.replace(/(?<!\\)\bintegral$/, '\\int ');
    return { value: before + after, cursor: before.length };
  }

  // 4. Instant unambiguous Greek/physics words at cursor (except when followed by letters)
  const instRe = new RegExp(`(?<!\\\\)\\b(${DESMOS_INSTANT_SYMBOLS})$`);
  if (instRe.test(before) && !/^[a-zA-Z]/.test(after)) {
    before = before.replace(instRe, '\\$1 ');
    return { value: before + after, cursor: before.length };
  }

  // 5. Boundary-triggered operators & short keywords (`alpha `, `sin(`, `inf `, `->`, `<=`, `>=`, `!=`)
  const expandedBefore = expandMathKeywords(before, false);
  return { value: expandedBefore + after, cursor: expandedBefore.length };
}

/**
 * Splits multi-line LaTeX on newlines or top-level `\\` (outside braces and \begin{...}...\end{...}).
 */
export function splitTopLevelLatexLines(raw: string): string[] {
  const src = raw || '';
  const trimmed = src.trim();
  // Unwrap outer \begin{gathered}...\end{gathered} or \begin{aligned}...\end{aligned} if whole expression is wrapped
  const envMatch = trimmed.match(/^\\begin\{(gathered|aligned|gather\*?|align\*?)\}([\s\S]*)\\end\{\1\}$/);
  const body = envMatch ? envMatch[2] : src;

  const lines: string[] = [];
  let cur = '';
  let braceDepth = 0;
  let envDepth = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '{' && body[i - 1] !== '\\') {
      braceDepth++;
      cur += ch;
      continue;
    }
    if (ch === '}' && body[i - 1] !== '\\') {
      braceDepth = Math.max(0, braceDepth - 1);
      cur += ch;
      continue;
    }
    if (body.startsWith('\\begin{', i)) {
      envDepth++;
      cur += '\\begin{';
      i += 6;
      continue;
    }
    if (body.startsWith('\\end{', i)) {
      envDepth = Math.max(0, envDepth - 1);
      cur += '\\end{';
      i += 4;
      continue;
    }
    if (braceDepth === 0 && envDepth === 0) {
      if (ch === '\n') {
        lines.push(cur);
        cur = '';
        continue;
      }
      if (ch === '\\' && body[i + 1] === '\\') {
        // Skip optional spacing bracket like \\[0.35em]
        i += 2;
        if (body[i] === '[') {
          const closeIdx = body.indexOf(']', i);
          if (closeIdx !== -1) i = closeIdx + 1;
        }
        i--; // compensate for loop i++
        lines.push(cur);
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  lines.push(cur);
  return lines;
}

export function renderLatexToHtml(latex: string, displayMode = true): { html: string; error?: string } {
  try {
    let source = latex || String.raw`\text{Empty}`;
    const lines = splitTopLevelLatexLines(source);
    if (lines.length > 1 && !/^\s*\\begin\{/.test(source)) {
      const cleaned = lines.map((l) => l.trim() || String.raw`\text{ }`);
      source = `\\begin{gathered} ${cleaned.join(' \\\\[0.35em] ')} \\end{gathered}`;
    }
    const html = katex.renderToString(source, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: true,
    });
    return { html };
  } catch (err: any) {
    return {
      html: `<span class="text-rose-400 font-mono text-xs">${err?.message || 'LaTeX Error'}</span>`,
      error: err?.message,
    };
  }
}
