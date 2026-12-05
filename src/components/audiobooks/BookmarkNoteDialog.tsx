import { useId, useState } from 'react';
import { useDialog } from '@/hooks/useDialog';
import { t } from '@/i18n';

/** Asks for the (optional) note of a bookmark. */
export function BookmarkNoteDialog({
  title,
  initialNote = '',
  subtitle,
  onSave,
  onClose
}: {
  title: string;
  initialNote?: string;
  subtitle?: string;
  onSave: (note: string) => Promise<unknown> | void;
  onClose: () => void;
}) {
  const labelId = useId();
  const dialogProps = useDialog(onClose, labelId);
  const [note, setNote] = useState(initialNote);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(note.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60 p-4" data-no-dismiss onClick={onClose}>
      <div
        {...dialogProps}
        className="w-full max-w-md rounded-2xl bg-slate-800 border border-slate-700 p-5 shadow-2xl outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={submit} className="space-y-4">
          <div>
            <h2 id={labelId} className="text-lg font-semibold text-white">{title}</h2>
            {subtitle && <p className="text-sm text-slate-400">{subtitle}</p>}
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder={t('Note (optional)')}
            aria-label={t('Note (optional)')}
            className="w-full rounded-lg bg-slate-900 p-3 text-white placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-emerald-400"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-slate-300 hover:bg-slate-700">
              {t('Cancel')}
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-emerald-500 text-white disabled:opacity-60">
              {t('Save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
