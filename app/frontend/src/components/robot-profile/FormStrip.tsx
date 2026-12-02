import type { FormItem } from '../../utils/robotProfileFormat';

const FORM_COLOURS: Record<FormItem['kind'], string> = {
  win: 'bg-success',
  first: 'bg-warning',
  loss: 'bg-error',
  draw: 'bg-secondary',
  placement: 'bg-surface-elevated',
  unknown: 'bg-surface-elevated',
};

interface FormStripProps {
  form: readonly FormItem[];
}

/** One square per recent battle, newest first: green win, gold 1st, red loss, grey other. */
export function FormStrip({ form }: FormStripProps) {
  return (
    <ol className="flex gap-1" aria-label="Recent results, newest first">
      {form.map((f) => (
        <li key={f.battleId} className={`h-4 w-4 rounded-sm ${FORM_COLOURS[f.kind]}`} title={f.label}>
          <span className="sr-only">{f.label}</span>
        </li>
      ))}
    </ol>
  );
}
