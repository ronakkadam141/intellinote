"use client";

import { useCallback, useEffect, useState } from "react";
import { apiClient } from "@/lib/apiClient";

interface Invite { id: string; role: string; workspaceName: string; inviterName: string }

const SEEN_KEY = "dismissed-invites";

export default function Invitations({ onAccepted }: { onAccepted: () => void }) {
    const [invites, setInvites] = useState<Invite[]>([]);
    const [dismissed, setDismissed] = useState<string[]>([]);
    const [error, setError] = useState("");

    const load = useCallback(() => {
        apiClient.get<{ invitations: Invite[] }>("/api/invitations")
            .then((res) => setInvites(res.invitations))
            .catch(() => {});
    }, []);

    useEffect(() => {
        try { setDismissed(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]")); } catch {}
        load();
        const timer = setInterval(load, 30_000); // fallback if the live connection drops
        window.addEventListener("live-update", load);
        return () => { clearInterval(timer); window.removeEventListener("live-update", load); };
    }, [load]);

    async function respond(id: string, action: "accept" | "decline") {
        setError("");
        try {
            await apiClient.post(`/api/invitations/${id}/${action}`);
            if (action === "accept") onAccepted();
        } catch (err) {
            setError(err instanceof Error ? err.message : "That didn't work. Try again.");
        }
        load();
    }

    function dismiss(id: string) {
        const next = [...dismissed, id].slice(-50);
        setDismissed(next);
        localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    }

    const popup = invites.find((i) => !dismissed.includes(i.id));
    const card = (i: Invite) => (
        <>
            <p><strong>{i.inviterName}</strong> invited you to join <strong>{i.workspaceName}</strong> as {i.role === "editor" ? "an editor" : "a viewer"}.</p>
            <div className="invite-actions">
                <button type="button" className="btn-primary" onClick={() => respond(i.id, "accept")}>Accept</button>
                <button type="button" className="btn-secondary" onClick={() => respond(i.id, "decline")}>Decline</button>
            </div>
        </>
    );

    return (
        <>
            <aside className="invite-column">
                <p className="section-label" style={{ marginTop: 0 }}>Invitations{invites.length > 0 && ` (${invites.length})`}</p>
                {error && <p className="error-text">{error}</p>}
                {invites.length === 0 && <p className="muted">No pending invitations.</p>}
                {invites.map((i) => <div key={i.id} className="invite-card">{card(i)}</div>)}
            </aside>
            {popup && (
                <div className="invite-card invite-popup" role="status">
                    <button type="button" className="ai-panel-close invite-close" onClick={() => dismiss(popup.id)} aria-label="Close notification">×</button>
                    {card(popup)}
                </div>
            )}
        </>
    );
}
