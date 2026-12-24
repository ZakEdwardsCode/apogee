import { useEffect, useState } from 'react';
import type { Progress } from '@/core/contracts';
import type { FlightRecord } from '@/core/types';
import { db } from '@/data';
import { evaluateMission, type MissionResult } from './missions';

/** Scores a finished flight against its mission and keeps the best result. Safe to call twice. */
export async function awardMission(flight: FlightRecord): Promise<{ result: MissionResult; before: number } | null> {
  if (!flight.missionId || flight.missionId.startsWith('c:')) return null; // the career keeps its own books
  const history = flight.missionId === 'thin-air' ? await db.listFlights() : [];
  const result = evaluateMission(flight.missionId, flight, history);
  if (!result) return null;
  const p = await db.getProgress(), before = p.missions[flight.missionId]?.stars ?? 0;
  if (result.stars > before) await db.saveProgress({ ...p, missions: { ...p.missions, [flight.missionId]: { stars: result.stars, flightId: flight.id, at: flight.createdAt } } });
  return { result, before };
}

export function useProgress(): Progress {
  const [p, setP] = useState<Progress>({ missions: {}, seenEquations: [] });
  useEffect(() => {
    let live = true;
    const load = (): void => { void db.getProgress().then((v) => { if (live) setP(v); }).catch(() => { /* keep what we have */ }); };
    load(); const a = db.onChange(load), b = db.onUser(load);
    return () => { live = false; a(); b(); };
  }, []);
  return p;
}
