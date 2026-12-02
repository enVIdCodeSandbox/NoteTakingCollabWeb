import { CALCULUS_SIMULATIONS } from './calculus';
import { LINALG_SIMULATIONS } from './linalg';
import { PHYSICS_SIMULATIONS } from './physics';
import { CHEMISTRY_SIMULATIONS } from './chemistry';
import { BIOLOGY_SIMULATIONS } from './biology';
import { CUSTOM_SIMULATION } from './custom';
import type { SimulationDef } from './types';

export const ALL_SIMULATIONS: SimulationDef[] = [
  ...CALCULUS_SIMULATIONS,
  ...LINALG_SIMULATIONS,
  ...PHYSICS_SIMULATIONS,
  ...CHEMISTRY_SIMULATIONS,
  ...BIOLOGY_SIMULATIONS,
  CUSTOM_SIMULATION,
];

export function getSimulationById(id: string): SimulationDef | undefined {
  return ALL_SIMULATIONS.find((s) => s.id === id);
}

export function getDefaultParams(def: SimulationDef): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of def.params) {
    out[p.key] = p.defaultValue;
  }
  return out;
}
