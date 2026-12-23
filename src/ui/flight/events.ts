import type { FlightEventType } from '@/core/types';
export const EVENT_NAMES: Record<FlightEventType, string> = {
  ignition: 'Ignition', liftoff: 'Lift-off', railExit: 'Off the rail', mach1: 'Mach 1', maxQ: 'Peak pressure', burnout: 'Burnout', separation: 'Stage away', stageIgnition: 'Next stage lit',
  apogee: 'Top of climb', drogue: 'Drogue', main: 'Main parachute', chuteFail: 'Parachute failed', flutter: 'Fin flutter', breakup: 'Break-up', motorBurst: 'Motor burst', karman: 'Space', touchdown: 'Touchdown', impact: 'Impact',
};
export const evTone = (t: FlightEventType): 'good' | 'bad' | 'plain' => (['chuteFail', 'flutter', 'breakup', 'motorBurst', 'impact'].includes(t) ? 'bad' : ['apogee', 'karman', 'touchdown', 'mach1'].includes(t) ? 'good' : 'plain');
/** The event's line without a first sentence that only repeats its title ("Lift-off." under Lift-off). */
export function eventText(e: { type: FlightEventType; text: string }): string {
  const cut = e.text.indexOf('. '), first = cut < 0 ? e.text : e.text.slice(0, cut), title = EVENT_NAMES[e.type].toLowerCase();
  if (!first.toLowerCase().startsWith(title) || first.split(' ').length > title.split(' ').length + 1) return e.text;
  return cut < 0 ? '' : e.text.slice(cut + 2);
}
