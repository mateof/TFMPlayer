import { useId } from 'react';
import { X } from 'lucide-react';
import { useDialog } from '@/hooks/useDialog';
import { useSettingsStore } from '@/stores/settingsStore';
import { t } from '@/i18n';
import { PlayerSkin } from './PlayerSkin';
import { resolveSkin, SKINS } from './skins';

/** Miniatures of every skin; the choice applies at once. */
export function SkinGrid({ cover }: { cover?: string | null }) {
  const current = resolveSkin(useSettingsStore((s) => s.playerSkin));
  const setAppearance = useSettingsStore((s) => s.setAppearance);
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={t('Player skin')}
      className="grid grid-cols-3 sm:grid-cols-4 gap-2"
      // The arrows choose a skin here instead of seeking in the track
      onKeyDown={(e) => {
        if (e.key.startsWith('Arrow') || e.key === ' ') e.stopPropagation();
      }}
    >
      {SKINS.map((skin) => (
        <label
          key={skin.id}
          className="relative flex flex-col gap-2 p-2 rounded-xl cursor-pointer bg-slate-900 ring-2 ring-transparent hover:ring-slate-600 has-checked:ring-emerald-500 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-emerald-400"
        >
          <input
            type="radio"
            name={name}
            value={skin.id}
            checked={current === skin.id}
            onChange={() => setAppearance({ playerSkin: skin.id })}
            className="sr-only"
          />
          <span data-skin={skin.id} className="relative block w-full aspect-square overflow-hidden pointer-events-none">
            <PlayerSkin skin={skin.id} still cover={cover} title="TFM" artist="" isPlaying={false} position={70} duration={200} />
          </span>
          <span className="text-xs text-center text-slate-200 leading-tight">{t(skin.label)}</span>
        </label>
      ))}
    </div>
  );
}

export function SkinPickerDialog({ cover, onClose }: { cover?: string | null; onClose: () => void }) {
  const dialogProps = useDialog(onClose, 'skin-picker-title');
  return (
    // data-no-dismiss: scrolling the list must not drag the player down
    <div data-no-dismiss className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        {...dialogProps}
        className="relative w-full max-w-xl max-h-[80dvh] flex flex-col bg-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl outline-none safe-area-bottom"
      >
        <div className="flex items-center justify-between p-4">
          <h2 id="skin-picker-title" className="text-white font-semibold">{t('Player skin')}</h2>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white" aria-label={t('Close')}>
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-4 pt-1">
          <SkinGrid cover={cover} />
        </div>
      </div>
    </div>
  );
}
