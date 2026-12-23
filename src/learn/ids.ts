/** Every equation the game can explain. Pass one of these to <Stat eq="..."> or openEquation(). */
export const EQUATION_IDS = [
  'newton2', 'weight', 'thrust', 'twr', 'impulse', 'isp', 'tsiolkovsky', 'burnRate', 'chamberPressure', 'nozzle', 'hoopStress',
  'drag', 'dragCoefficient', 'reynolds', 'mach', 'soundSpeed', 'dynamicPressure', 'density',
  'cg', 'cp', 'stability', 'flutter', 'angularAcceleration', 'inertia', 'railExit', 'terminalVelocity',
  'coastHeight', 'kineticEnergy', 'potentialEnergy', 'windDrift', 'gravityLoss', 'pid', 'moonFall', 'escapeVelocity', 'gLoad',
] as const;
export type EquationId = (typeof EQUATION_IDS)[number];
