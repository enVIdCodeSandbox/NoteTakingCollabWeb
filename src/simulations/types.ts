export type SimCategory =
  | 'Calculus (1/2/3)'
  | 'Linear Algebra'
  | 'Physics: Mechanics'
  | 'Physics: E&M & Waves'
  | 'Physics: Quantum'
  | 'Chemistry'
  | 'Biology'
  | 'Custom';

export interface SimParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface SimulationDef {
  id: string;
  title: string;
  category: SimCategory;
  description: string;
  equationLatex?: string;
  defaultWidth: number;
  defaultHeight: number;
  params: SimParamDef[];
  createState: (params: Record<string, number>, customCode?: string) => any;
  step: (state: any, dt: number, params: Record<string, number>, customCode?: string) => void;
  draw: (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    state: any,
    params: Record<string, number>,
    customCode?: string
  ) => void;
}
