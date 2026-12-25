// Standing orders, for all Heroes in Settings and for one in their sheet.
import { Choices } from './kit.tsx';
import { say, type Orders } from './orders.ts';

export function OrdersEditor({ value: o, onChange }: { value: Orders; onChange: (o: Orders) => void }) {
  const r = o.react, on = (x: Partial<Orders['react']>): void => onChange({ ...o, react: { ...r, ...x } }), auto = r.mode === 'above' || r.mode === 'auto';
  return (
    <div class="orders stack">
      <div><h4>Reactions</h4><Choices label="Reactions" value={r.mode} options={[['ask', 'Always ask'], ['above', 'Ask if grave'], ['auto', 'Act if grave'], ['never', 'Never']]} onChange={(mode) => on({ mode })} /></div>
      {auto && <div class="pair"><div><h4>Chance to be Knocked Out</h4><Choices label="Chance to be Knocked Out" value={r.ko} options={[[0.05, '5%'], [0.15, '15%'], [0.3, '30%']]} onChange={(ko) => on({ ko })} /></div><div><h4>Or damage on average</h4><Choices label="Damage on average" value={r.dmg} options={[[3, '3'], [5, '5'], [8, '8']]} onChange={(dmg) => on({ dmg })} /></div></div>}
      {r.mode === 'auto' && <div><h4>Which Reaction</h4><Choices label="Which Reaction" value={r.name ?? 'best'} options={[['best', 'The best'], ['Dodge', 'Dodge'], ['Block', 'Block'], ['Parry', 'Parry']]} onChange={(name) => on({ name })} /></div>}
      <div><h4>Luck</h4><Choices label="Luck" value={o.luck.mode} options={[['ask', 'Always ask'], ['useful', 'When it matters'], ['never', 'Never']]} onChange={(mode) => onChange({ ...o, luck: { mode } })} /></div>
      <p class="quiet" role="status">{say(o)}</p>
    </div>
  );
}
