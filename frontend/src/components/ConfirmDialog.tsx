"use client";

import { useState, FormEvent } from "react";

interface Props {
    title: string;
    message?: string;
    confirmLabel: string;
    danger?: boolean;
    /** When set, the dialog shows a text field starting with this value. */
    initialValue?: string;
    onConfirm: (value: string) => unknown;
    onClose: () => void;
}

export default function ConfirmDialog({ title, message, confirmLabel, danger, initialValue, onConfirm, onClose }: Props) {
    const [value, setValue] = useState(initialValue ?? "");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const hasInput = initialValue !== undefined;

    async function submit(e: FormEvent) {
        e.preventDefault();
        setPending(true);
        setError("");
        try {
            await onConfirm(value.trim());
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "That didn't work. Try again.");
            setPending(false);
        }
    }

    return (
        <div className="modal-overlay" onKeyDown={(e) => e.key === "Escape" && onClose()}>
            <form className="modal-dialog" role="dialog" aria-modal="true" aria-label={title} onSubmit={submit}>
                <h3 style={{ marginTop: 0 }}>{title}</h3>
                {message && <p className="muted">{message}</p>}
                {hasInput && (
                    <input value={value} onChange={(e) => setValue(e.target.value)} autoFocus style={{ width: "100%", marginBottom: "1.25rem" }} />
                )}
                {error && <p className="error-text">{error}</p>}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                    <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
                    <button type="submit" className={danger ? "btn-danger" : "btn-primary"} style={{ width: "auto" }} autoFocus={!hasInput} disabled={pending || (hasInput && !value.trim())}>
                        {confirmLabel}
                    </button>
                </div>
            </form>
        </div>
    );
}
