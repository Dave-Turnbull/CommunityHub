import { clsx } from 'clsx'

const OPTIONS: { value: boolean | null; label: string }[] = [
    { value: null, label: 'Default' },
    { value: true, label: 'On' },
    { value: false, label: 'Off' },
]

/**
 * A three-way segmented control for one delivery (email/in-app) of a
 * notification preference — null means "Default" (no row for this
 * delivery; falls through to whatever the next layer down resolves to),
 * distinct from an explicit true/false. Same shape as
 * roles/TriStateOverride, but for the notification-preference-layers tri-
 * state rather than a permission override — see docs/notifications.md's
 * "Preference layers".
 */
export function TriStateToggle({
    value, onChange, disabled, label,
}: {
    value: boolean | null
    onChange: (value: boolean | null) => void
    disabled?: boolean
    label: string
}) {
    return (
        <div role="radiogroup" aria-label={label} className="inline-flex rounded-md overflow-hidden border border-sixth">
            {OPTIONS.map((option) => (
                <button
                    key={String(option.value)}
                    type="button"
                    role="radio"
                    aria-checked={value === option.value}
                    disabled={disabled}
                    onClick={() => onChange(option.value)}
                    className={clsx(
                        'px-2 py-1 text-[11px] font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed',
                        value === option.value
                            ? option.value === false
                                ? 'bg-danger text-inverse'
                                : option.value === true
                                  ? 'bg-accent-primary text-inverse'
                                  : 'bg-sixth text-text-primary'
                            : 'bg-third text-text-muted hover:text-text-secondary'
                    )}
                >
                    {option.label}
                </button>
            ))}
        </div>
    )
}
