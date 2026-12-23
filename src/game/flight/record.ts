import type { FlightRecord, LaunchConfig, RocketDesign } from '@/core/types';
import type { IFlight } from '@/core/contracts';
import { uid } from '@/core/defaults';

export function buildRecord(design: RocketDesign, launch: LaunchConfig, f: IFlight, missionId: string | null): FlightRecord {
  const summary = structuredClone(f.finish());
  return { id: uid(), createdAt: Date.now(), design: structuredClone(design), launch: structuredClone(launch), summary, events: structuredClone(f.events), telemetry: structuredClone(f.telemetry), missionId, notes: '' };
}
