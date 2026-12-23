/** The simulation engine. Pure TypeScript: no DOM, no three.js, safe in a worker. */
export { computeMotor } from './motor';
export { airAt, gravityAt } from './atmosphere';
export { analyseDesign } from './analyse';
export { createFlight, HARD_LANDING, RAIL_STANDOFF, SOFT_LANDING } from './flight';
export { lossBudget } from './explain';
