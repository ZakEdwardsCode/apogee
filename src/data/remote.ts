/** What the sync logic needs from a server. The Supabase version is in supabase.ts. */
import type { Progress } from '@/core/contracts';
import type { FlightRecord, RocketDesign } from '@/core/types';

export interface DbUser { id: string; email: string; name: string }

/** A flight as lists see it: no telemetry, but a thumbnail and a short altitude curve. */
export type FlightListItem = Omit<FlightRecord, 'telemetry'> & { thumbnail: string | null; spark: number[] };

export interface Remote {
  signUp(email: string, password: string, name: string): Promise<DbUser>;
  signIn(email: string, password: string): Promise<DbUser>;
  signOut(): Promise<void>;
  /** the signed-in user from a saved session, or null. Throws when offline. */
  restore(): Promise<DbUser | null>;
  onSignedOut(cb: () => void): void;
  pullDesigns(): Promise<RocketDesign[]>;
  pullFlights(): Promise<FlightListItem[]>;
  pullTelemetry(flightId: string): Promise<string | null>;
  pullProgress(): Promise<Progress | null>;
  pushDesign(uid: string, d: RocketDesign): Promise<void>;
  pushFlight(uid: string, f: FlightListItem, telemetry: string | null): Promise<void>;
  pushProgress(uid: string, p: Progress): Promise<void>;
  dropDesign(id: string): Promise<void>;
  dropFlight(id: string): Promise<void>;
}

/** The server understood and said no: trying again will not help. */
export class RejectedError extends Error {}
/** Something to show the player as it is. */
export class FriendlyError extends Error {}
