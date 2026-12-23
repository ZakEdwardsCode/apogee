import type { ReactNode } from 'react';
import { set, useGame, type Settings } from '@/core/store';
import { Segmented, Sheet, Slider, Toggle } from '@/ui/kit';

const put = (p: Partial<Settings>): void => set((s) => ({ settings: { ...s.settings, ...p } }));
const NOTE: Record<Settings['quality'], string> = { auto: 'The game picks what your computer can manage.', low: 'For older laptops. Everything still works.', medium: 'A good balance.', high: 'Full shadows, haze and glow.', ultra: 'Everything on. Needs a proper graphics card.' };
export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }): ReactNode {
  const s = useGame((g) => g.settings);
  return <Sheet open={open} onClose={onClose} title="Settings"><div className="ti-settings">
    <div><Segmented label="Picture quality" showLabel options={[{ id: 'auto', label: 'Auto' }, { id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'ultra', label: 'Ultra' }]} value={s.quality} onChange={(quality) => put({ quality })} /><p className="ak-hint">{NOTE[s.quality]}</p></div>
    <Slider label="Sound" quantity="percent" dp={0} step={0.05} min={0} max={1} value={s.volume} onChange={(volume) => put({ volume })} /><Slider label="Music" quantity="percent" dp={0} step={0.05} min={0} max={1} value={s.music} onChange={(music) => put({ music })} />
    <Segmented label="Units" showLabel options={[{ id: 'metric', label: 'Metres, kilograms' }, { id: 'imperial', label: 'Feet, pounds' }]} value={s.imperial ? 'imperial' : 'metric'} onChange={(v) => put({ imperial: v === 'imperial' })} />
    <Toggle label="Less movement" hint="Calmer cameras, no shake, no sliding panels" checked={s.reducedMotion} onChange={(reducedMotion) => put({ reducedMotion })} />
  </div></Sheet>;
}
