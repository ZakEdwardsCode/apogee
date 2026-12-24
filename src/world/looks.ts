import type { SiteId } from '@/core/types';
import type { GroundLook } from './terrain';
import type { Pad } from './heightfield';
export interface SiteWorld { look: GroundLook; pads: Pad[]; seaLevel: number | null; surface: 'grass' | 'sand' | 'rock' | 'dust' }
export const SITE_WORLD: Record<SiteId, SiteWorld> = {
  coast: { seaLevel: -4, surface: 'grass', pads: [[0, -25, 14, 40], [0, 30, 20, 50], [-205, 60, 9, 30], [235, 95, 9, 30]],
    look: { layers: ['coast_sand_01', 'leafy_grass', 'seaside_rock', 'coast_land_rocks_01'], scale: [2.6, 2.2, 3.4, 5], bump: [.55, .8, 1.1, .9], contrast: [.55, .85, .8, .8], rough: [1, 1, .95, 1], far: [.45, .6, .8, .7], sea: -4, cliff: 2 } },
  desert: { seaLevel: null, surface: 'dust', pads: [[0, -25, 14, 40], [0, 30, 20, 50], [-190, -120, 9, 28], [215, 70, 9, 28]],
    look: { layers: ['mud_cracked_dry_03', 'red_laterite_soil_stones', 'dry_ground_rocks', 'cliff_side'], scale: [2.4, 2.2, 3, 7], bump: [1.1, .9, 1, 1.3], contrast: [.95, .7, .8, .95], rough: [1, 1, 1, 1], far: [.4, .55, .6, .9], cliff: 3 } },
  alpine: { seaLevel: null, surface: 'grass', pads: [[0, -25, 13, 38], [0, 30, 18, 45], [-185, 70, 9, 30], [200, 20, 9, 30]],
    look: { layers: ['aerial_grass_rock', 'rocky_trail', 'rock_face_03', 'snow_02'], scale: [3.2, 2.6, 7, 4], bump: [.8, 1, 1.3, .6], contrast: [.6, .85, .9, .8], rough: [1, 1, 1, .8], far: [.6, .7, .9, .55], cliff: 2 } },
  moon: { seaLevel: null, surface: 'dust', pads: [[0, -25, 12, 34], [0, 30, 16, 40], [-190, -60, 8, 24], [180, 110, 8, 24]],
    look: { layers: ['moon_dusted_03', 'moon_01', 'moon_footprints_01', 'moon_macro_01'], scale: [2.2, 3.2, 3.6, 6], bump: [1.1, 1.2, .9, 1.3], contrast: [.8, .9, .9, .9], rough: [1, 1, 1, 1], far: [.22, .25, .2, .5], cliff: 3 } },
  mars: { seaLevel: null, surface: 'dust', pads: [[0, -25, 13, 36], [0, 30, 18, 42], [-175, 95, 9, 26], [190, -40, 9, 26]],
    look: { layers: ['red_sand', 'dry_ground_rocks', 'aerial_beach_01', 'rock_face_03'], scale: [2.6, 3, 2.6, 7], bump: [.9, 1.1, 1.1, 1.2], contrast: [.8, .8, .8, .85], rough: [1, 1, 1, 1], far: [.55, .65, .35, .9], cliff: 3 } },
};
