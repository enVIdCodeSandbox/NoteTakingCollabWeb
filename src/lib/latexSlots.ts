export type MatrixEnv = 'bmatrix' | 'pmatrix' | 'vmatrix' | 'Bmatrix' | 'Vmatrix' | 'matrix' | 'cases';

export type LatexSlotNode =
  | { id: string; kind: 'text'; value: string }
  | { id: string; kind: 'frac'; num: string; den: string }
  | { id: string; kind: 'matrix'; env: MatrixEnv; rows: string[][] }
  | {
      id: string;
      kind: 'bigop';
      op: '\\int' | '\\iint' | '\\iiint' | '\\oint' | '\\sum' | '\\prod';
      lower: string;
      upper: string;
    }
  | { id: string; kind: 'lim'; sub: string }
  | { id: string; kind: 'sqrt'; index: string; body: string }
  | { id: string; kind: 'accent'; cmd: '\\vec' | '\\hat' | '\\overline'; body: string }
  | { id: string; kind: 'paren'; inner: string }
  | { id: string; kind: 'sup'; body: string }
  | { id: string; kind: 'sub'; body: string };

let seqCounter = 0;
const nextId = (prefix: string) => `${prefix}-${++seqCounter}`;

function skipSpaces(src: string, idx: number): number {
  let i = idx;
  while (i < src.length && /\s/.test(src[i])) i++;
  return i;
}

/**
 * Reads a `{...}` braced group starting at `idx`, returning inner content & next index.
 */
function readBraced(src: string, idx: number): { value: string; nextIdx: number } | null {
  const i = skipSpaces(src, idx);
  if (i >= src.length || src[i] !== '{') return null;
  let depth = 0;
  const start = i + 1;
  for (let k = i; k < src.length; k++) {
    const ch = src[k];
    if (ch === '\\') {
      k++; // skip escaped char
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return { value: src.slice(start, k), nextIdx: k + 1 };
      }
    }
  }
  return null;
}

/**
 * Reads a `[...]` optional bracket group starting at `idx`.
 */
function readBracketed(src: string, idx: number): { value: string; nextIdx: number } | null {
  const i = skipSpaces(src, idx);
  if (i >= src.length || src[i] !== '[') return null;
  let depth = 0;
  const start = i + 1;
  for (let k = i; k < src.length; k++) {
    const ch = src[k];
    if (ch === '\\') {
      k++;
      continue;
    }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        return { value: src.slice(start, k), nextIdx: k + 1 };
      }
    }
  }
  return null;
}

/**
 * Reads either `{...}` or a single token/command as subscript/superscript argument.
 */
function readScriptArg(src: string, idx: number): { value: string; nextIdx: number } | null {
  const i = skipSpaces(src, idx);
  if (i >= src.length) return null;
  if (src[i] === '{') return readBraced(src, i);
  if (src[i] === '\\') {
    const m = src.slice(i).match(/^\\[a-zA-Z]+/);
    if (m) return { value: m[0], nextIdx: i + m[0].length };
  }
  return { value: src[i], nextIdx: i + 1 };
}

function splitTopLevel(input: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let beginDepth = 0;
  let last = 0;
  for (let i = 0; i < input.length; i++) {
    if (input[i] === '\\') {
      if (input.startsWith('\\begin{', i)) beginDepth++;
      else if (input.startsWith('\\end{', i)) beginDepth = Math.max(0, beginDepth - 1);
      else if (depth === 0 && beginDepth === 0 && input.startsWith(sep, i)) {
        out.push(input.slice(last, i).trim());
        i += sep.length - 1;
        last = i + 1;
        continue;
      }
      if (sep !== '\\\\' && input[i + 1] === '\\') {
        i++;
        continue;
      }
      if (sep !== '\\\\') i++;
      continue;
    }
    if (input[i] === '{') depth++;
    else if (input[i] === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0 && beginDepth === 0 && input.startsWith(sep, i)) {
      out.push(input.slice(last, i).trim());
      i += sep.length - 1;
      last = i + 1;
    }
  }
  out.push(input.slice(last).trim());
  return out;
}

const MATRIX_ENVS = new Set<string>(['bmatrix', 'pmatrix', 'vmatrix', 'Bmatrix', 'Vmatrix', 'matrix', 'cases']);

function parseMatrixBody(body: string): string[][] {
  const rawRows = splitTopLevel(body.trim(), '\\\\');
  const rows = rawRows
    .filter((r, idx) => r.length > 0 || idx < rawRows.length - 1)
    .map((r) => splitTopLevel(r, '&'));
  if (rows.length === 0) return [['', ''], ['', '']];
  const maxCols = Math.max(1, ...rows.map((r) => r.length));
  return rows.map((r) => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push('');
    return padded;
  });
}

function matchBigOp(src: string, idx: number): { op: '\\int' | '\\iint' | '\\iiint' | '\\oint' | '\\sum' | '\\prod'; afterOp: number } | null {
  const ops: ('\\iiint' | '\\iint' | '\\int' | '\\oint' | '\\sum' | '\\prod')[] = [
    '\\iiint',
    '\\iint',
    '\\int',
    '\\oint',
    '\\sum',
    '\\prod',
  ];
  for (const op of ops) {
    if (src.startsWith(op, idx)) {
      const nextCh = src[idx + op.length] || '';
      if (!/[a-zA-Z]/.test(nextCh)) {
        return { op, afterOp: idx + op.length };
      }
    }
  }
  return null;
}

function findMatchingRightParen(src: string, startAfterLeft: number): { inner: string; nextIdx: number } | null {
  let depth = 1;
  for (let i = startAfterLeft; i < src.length; i++) {
    if (src.startsWith('\\left(', i)) {
      depth++;
      i += 5;
      continue;
    }
    if (src.startsWith('\\right)', i)) {
      depth--;
      if (depth === 0) {
        return { inner: src.slice(startAfterLeft, i).trim(), nextIdx: i + 7 };
      }
      i += 6;
      continue;
    }
  }
  return null;
}

/**
 * Parses LaTeX into inline text segments and interactive structured box nodes
 * (matrices, fractions/derivatives, integrals, sums/products, limits, roots, vectors/hats, \left(...\right)).
 */
export function parseLatexToNodes(src: string): LatexSlotNode[] {
  seqCounter = 0;
  const nodes: LatexSlotNode[] = [];
  let textBuf = '';
  let i = 0;

  const flushText = () => {
    if (textBuf.trim().length > 0) {
      nodes.push({ id: nextId('txt'), kind: 'text', value: textBuf });
    }
    textBuf = '';
  };

  while (i < src.length) {
    // 1. \begin{env} ... \end{env}
    if (src.startsWith('\\begin{', i)) {
      const closeName = src.indexOf('}', i + 7);
      if (closeName > 0) {
        const env = src.slice(i + 7, closeName);
        const endTag = `\\end{${env}}`;
        const endIdx = src.indexOf(endTag, closeName + 1);
        if (endIdx >= 0 && MATRIX_ENVS.has(env)) {
          flushText();
          const body = src.slice(closeName + 1, endIdx);
          nodes.push({
            id: nextId('mat'),
            kind: 'matrix',
            env: env as MatrixEnv,
            rows: parseMatrixBody(body),
          });
          i = endIdx + endTag.length;
          continue;
        }
      }
    }

    // 2. \frac{num}{den} or \dfrac{num}{den}
    if (src.startsWith('\\frac', i) && !/[a-zA-Z]/.test(src[i + 5] || '')) {
      const g1 = readBraced(src, i + 5);
      const g2 = g1 ? readBraced(src, g1.nextIdx) : null;
      if (g1 && g2) {
        flushText();
        nodes.push({ id: nextId('frac'), kind: 'frac', num: g1.value, den: g2.value });
        i = g2.nextIdx;
        continue;
      }
    }
    if (src.startsWith('\\dfrac', i) && !/[a-zA-Z]/.test(src[i + 6] || '')) {
      const g1 = readBraced(src, i + 6);
      const g2 = g1 ? readBraced(src, g1.nextIdx) : null;
      if (g1 && g2) {
        flushText();
        nodes.push({ id: nextId('frac'), kind: 'frac', num: g1.value, den: g2.value });
        i = g2.nextIdx;
        continue;
      }
    }

    // 3. \sqrt[n]{body} or \sqrt{body}
    if (src.startsWith('\\sqrt', i) && !/[a-zA-Z]/.test(src[i + 5] || '')) {
      const opt = readBracketed(src, i + 5);
      const bodyGroup = readBraced(src, opt ? opt.nextIdx : i + 5);
      if (bodyGroup) {
        flushText();
        nodes.push({
          id: nextId('sqrt'),
          kind: 'sqrt',
          index: opt?.value || '',
          body: bodyGroup.value,
        });
        i = bodyGroup.nextIdx;
        continue;
      }
    }

    // 4. Big operators: \int, \iint, \iiint, \oint, \sum, \prod with optional _{...}^{...}
    const big = matchBigOp(src, i);
    if (big) {
      let cur = skipSpaces(src, big.afterOp);
      let lower = '';
      let upper = '';
      for (let pass = 0; pass < 2; pass++) {
        cur = skipSpaces(src, cur);
        if (src[cur] === '_' && !lower) {
          const arg = readScriptArg(src, cur + 1);
          if (arg) {
            lower = arg.value;
            cur = arg.nextIdx;
            continue;
          }
        } else if (src[cur] === '^' && !upper) {
          const arg = readScriptArg(src, cur + 1);
          if (arg) {
            upper = arg.value;
            cur = arg.nextIdx;
            continue;
          }
        }
        break;
      }
      flushText();
      nodes.push({ id: nextId('op'), kind: 'bigop', op: big.op, lower, upper });
      i = cur;
      continue;
    }

    // 5. \lim_{...}
    if (src.startsWith('\\lim', i) && !/[a-zA-Z]/.test(src[i + 4] || '')) {
      let cur = skipSpaces(src, i + 4);
      let sub = '';
      if (src[cur] === '_') {
        const arg = readScriptArg(src, cur + 1);
        if (arg) {
          sub = arg.value;
          cur = arg.nextIdx;
        }
      }
      flushText();
      nodes.push({ id: nextId('lim'), kind: 'lim', sub });
      i = cur;
      continue;
    }

    // 6. Accents: \vec{v}, \hat{H}, \overline{z}
    const accentCmds: ('\\vec' | '\\hat' | '\\overline')[] = ['\\vec', '\\hat', '\\overline'];
    let matchedAccent = false;
    for (const cmd of accentCmds) {
      if (src.startsWith(cmd, i) && !/[a-zA-Z]/.test(src[i + cmd.length] || '')) {
        const grp = readBraced(src, i + cmd.length);
        if (grp) {
          flushText();
          nodes.push({ id: nextId('acc'), kind: 'accent', cmd, body: grp.value });
          i = grp.nextIdx;
          matchedAccent = true;
          break;
        }
      }
    }
    if (matchedAccent) continue;

    // 7. \left( ... \right) (when inner has no nested structured blocks like nested frac/matrix)
    if (src.startsWith('\\left(', i)) {
      const mParen = findMatchingRightParen(src, i + 6);
      if (mParen && !/\\(frac|begin\{)/.test(mParen.inner)) {
        flushText();
        nodes.push({ id: nextId('par'), kind: 'paren', inner: mParen.inner });
        i = mParen.nextIdx;
        continue;
      }
    }

    // 8. Superscript ^{...} or ^x, Subscript _{...} or _x
    if (src[i] === '^') {
      const arg = readScriptArg(src, i + 1);
      if (arg) {
        flushText();
        nodes.push({ id: nextId('sup'), kind: 'sup', body: arg.value });
        i = arg.nextIdx;
        continue;
      }
    }
    if (src[i] === '_') {
      const arg = readScriptArg(src, i + 1);
      if (arg) {
        flushText();
        nodes.push({ id: nextId('sub'), kind: 'sub', body: arg.value });
        i = arg.nextIdx;
        continue;
      }
    }

    textBuf += src[i];
    i++;
  }

  flushText();
  return nodes;
}

export function serializeLatexNodes(nodes: LatexSlotNode[]): string {
  const parts: string[] = [];
  for (let idx = 0; idx < nodes.length; idx++) {
    const n = nodes[idx];
    let s = '';
    if (n.kind === 'text') {
      s = n.value;
    } else if (n.kind === 'frac') {
      s = `\\frac{${n.num}}{${n.den}}`;
    } else if (n.kind === 'matrix') {
      const rowsLatex = n.rows.map((r) => r.join(' & ')).join(' \\\\ ');
      s = `\\begin{${n.env}} ${rowsLatex} \\end{${n.env}}`;
    } else if (n.kind === 'bigop') {
      const sub = n.lower.trim() ? `_{${n.lower}}` : '';
      const sup = n.upper.trim() ? `^{${n.upper}}` : '';
      s = `${n.op}${sub}${sup}`;
    } else if (n.kind === 'lim') {
      s = n.sub.trim() ? `\\lim_{${n.sub}}` : '\\lim';
    } else if (n.kind === 'sqrt') {
      s = n.index.trim() ? `\\sqrt[${n.index}]{${n.body}}` : `\\sqrt{${n.body}}`;
    } else if (n.kind === 'accent') {
      s = `${n.cmd}{${n.body}}`;
    } else if (n.kind === 'paren') {
      s = `\\left(${n.inner}\\right)`;
    } else if (n.kind === 'sup') {
      s = `^{${n.body}}`;
    } else if (n.kind === 'sub') {
      s = `_{${n.body}}`;
    }

    if (idx > 0 && parts.length > 0) {
      const prev = parts[parts.length - 1];
      const noSpaceBefore = n.kind === 'sup' || n.kind === 'sub';
      if (!noSpaceBefore && prev.length > 0 && s.length > 0 && !/\s$/.test(prev) && !/^\s/.test(s)) {
        if (n.kind !== 'text' || nodes[idx - 1].kind !== 'text') {
          parts.push(' ');
        }
      }
    }
    parts.push(s);
  }
  return parts.join('').replace(/[ \t]{2,}/g, ' ').trim();
}

export interface SlotTemplateDef {
  id: string;
  label: string;
  shortPreview: string;
  createNodes: () => LatexSlotNode[];
}

export const INTERACTIVE_SLOT_TEMPLATES: SlotTemplateDef[] = [
  {
    id: 'matrix2',
    label: '2×2 Matrix',
    shortPreview: '[ ]',
    createNodes: () => [
      { id: nextId('mat'), kind: 'matrix', env: 'bmatrix', rows: [['a', 'b'], ['c', 'd']] },
    ],
  },
  {
    id: 'matrix3',
    label: '3×3 Matrix',
    shortPreview: '3×3',
    createNodes: () => [
      {
        id: nextId('mat'),
        kind: 'matrix',
        env: 'bmatrix',
        rows: [
          ['1', '0', '0'],
          ['0', '1', '0'],
          ['0', '0', '1'],
        ],
      },
    ],
  },
  {
    id: 'vector',
    label: 'Vector',
    shortPreview: '(x,y,z)',
    createNodes: () => [
      { id: nextId('mat'), kind: 'matrix', env: 'pmatrix', rows: [['x'], ['y'], ['z']] },
    ],
  },
  {
    id: 'frac',
    label: 'Fraction',
    shortPreview: 'a/b',
    createNodes: () => [{ id: nextId('frac'), kind: 'frac', num: 'a', den: 'b' }],
  },
  {
    id: 'deriv',
    label: 'Derivative',
    shortPreview: 'd/dx',
    createNodes: () => [
      { id: nextId('frac'), kind: 'frac', num: 'd', den: 'dx' },
      { id: nextId('par'), kind: 'paren', inner: 'f(x)' },
    ],
  },
  {
    id: 'partial',
    label: 'Partial ∂',
    shortPreview: '∂f/∂x',
    createNodes: () => [{ id: nextId('frac'), kind: 'frac', num: '\\partial f', den: '\\partial x' }],
  },
  {
    id: 'integral',
    label: 'Integral',
    shortPreview: '∫ₐᵇ',
    createNodes: () => [
      { id: nextId('op'), kind: 'bigop', op: '\\int', lower: 'a', upper: 'b' },
      { id: nextId('txt'), kind: 'text', value: 'f(x)\\,dx' },
    ],
  },
  {
    id: 'double-int',
    label: 'Double ∫∫',
    shortPreview: '∬_S',
    createNodes: () => [
      { id: nextId('op'), kind: 'bigop', op: '\\iint', lower: 'S', upper: '' },
      { id: nextId('txt'), kind: 'text', value: 'f(x,y)\\,dA' },
    ],
  },
  {
    id: 'sum',
    label: 'Sum Σ',
    shortPreview: 'Σ',
    createNodes: () => [
      { id: nextId('op'), kind: 'bigop', op: '\\sum', lower: 'n=0', upper: '\\infty' },
      { id: nextId('txt'), kind: 'text', value: 'a_n x^n' },
    ],
  },
  {
    id: 'limit',
    label: 'Limit',
    shortPreview: 'lim',
    createNodes: () => [
      { id: nextId('lim'), kind: 'lim', sub: 'x \\to \\infty' },
      { id: nextId('frac'), kind: 'frac', num: 'f(x)', den: 'g(x)' },
    ],
  },
  {
    id: 'sqrt',
    label: 'Root √',
    shortPreview: '√x',
    createNodes: () => [{ id: nextId('sqrt'), kind: 'sqrt', index: '', body: 'x' }],
  },
  {
    id: 'sup',
    label: 'Power xⁿ',
    shortPreview: 'x^n',
    createNodes: () => [
      { id: nextId('txt'), kind: 'text', value: 'x' },
      { id: nextId('sup'), kind: 'sup', body: '2' },
    ],
  },
  {
    id: 'sub',
    label: 'Subscript xₙ',
    shortPreview: 'x_n',
    createNodes: () => [
      { id: nextId('txt'), kind: 'text', value: 'x' },
      { id: nextId('sub'), kind: 'sub', body: 'i' },
    ],
  },
  {
    id: 'cases',
    label: 'Piecewise {',
    shortPreview: '{ }',
    createNodes: () => [
      {
        id: nextId('mat'),
        kind: 'matrix',
        env: 'cases',
        rows: [
          ['2x + 3y', 'x \\ge 0'],
          ['-x', 'x < 0'],
        ],
      },
    ],
  },
];
