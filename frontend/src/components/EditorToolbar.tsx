"use client";

import { useRef } from "react";
import { useEditorState, type Editor } from "@tiptap/react";

const SYMBOLS = "α β γ δ ε θ λ μ π ρ σ τ φ χ ψ ω Γ Δ Θ Λ Π Σ Φ Ω ∑ ∏ ∫ ∂ ∇ √ ∞ ≈ ≠ ≤ ≥ ± × ÷ · ∈ ∉ ⊂ ⊆ ∪ ∩ ∀ ∃ → ← ⇒ ⇔ ℝ ℕ".split(" ");

interface Props {
    editor: Editor;
    uploading: boolean;
    onImage: () => void;
    onFormula: () => void;
}

export default function EditorToolbar({ editor, uploading, onImage, onFormula }: Props) {
    const symbolsRef = useRef<HTMLDetailsElement>(null);
    const inTable = useEditorState({ editor, selector: ({ editor }) => editor.isActive("table") });
    const chain = () => editor.chain().focus();

    const tableActions = [
        ["+ Row", () => chain().addRowAfter().run()],
        ["+ Column", () => chain().addColumnAfter().run()],
        ["Delete row", () => chain().deleteRow().run()],
        ["Delete column", () => chain().deleteColumn().run()],
        ["Delete table", () => chain().deleteTable().run()],
    ] as const;

    return (
        // Keeping the mouse-down default off preserves the cursor position in the note.
        <div className="editor-toolbar" onMouseDown={(e) => e.preventDefault()}>
            <button type="button" onClick={onImage} disabled={uploading}>{uploading ? "Uploading…" : "Insert Image"}</button>
            <button type="button" onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} disabled={inTable}>Insert Table</button>
            <button type="button" onClick={onFormula}>Formula</button>
            <details ref={symbolsRef}>
                <summary>Symbols</summary>
                <div className="symbol-grid">
                    {SYMBOLS.map((s) => (
                        <button key={s} type="button" onClick={() => { chain().insertContent(s).run(); symbolsRef.current?.removeAttribute("open"); }}>{s}</button>
                    ))}
                </div>
            </details>
            {inTable && (
                <span className="table-actions">
                    {tableActions.map(([label, run]) => <button key={label} type="button" onClick={run}>{label}</button>)}
                </span>
            )}
        </div>
    );
}
