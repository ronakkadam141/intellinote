"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { apiClient } from "@/lib/apiClient";

interface Notice { _id: string; message: string }

export default function LiveEvents() {
    const { user } = useAuth();
    const [notices, setNotices] = useState<Notice[]>([]);
    const userId = user?.id;

    useEffect(() => {
        if (!userId) return;
        const abort = new AbortController();
        let retry: ReturnType<typeof setTimeout>;

        function refresh() {
            window.dispatchEvent(new Event("live-update"));
            window.dispatchEvent(new Event("tree-changed"));
            apiClient.get<{ notifications: Notice[] }>("/api/events/notifications")
                .then((res) => setNotices(res.notifications))
                .catch(() => {});
        }

        function handle(data: { removedFrom?: string; roleChanged?: string }) {
            const here = (id?: string) => !!id && window.location.pathname.includes(id);
            // Leave a workspace you can no longer see; reload one where your permissions changed.
            if (here(data.removedFrom)) window.location.assign("/workspaces");
            else if (here(data.roleChanged)) window.location.reload();
            else refresh();
        }

        // fetch rather than EventSource, so the token travels in a header and not the URL.
        async function listen() {
            try {
                const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/events`, {
                    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
                    signal: abort.signal,
                });
                if (!res.ok || !res.body) throw new Error("stream failed");
                refresh(); // catch up on anything missed while disconnected
                const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
                let buffer = "";
                for (;;) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    const parts = (buffer + value).split("\n\n");
                    buffer = parts.pop() ?? "";
                    parts.filter((p) => p.startsWith("data: ")).forEach((p) => handle(JSON.parse(p.slice(6))));
                }
            } catch {
                // network drop or sleeping server: retry below
            }
            if (!abort.signal.aborted) retry = setTimeout(listen, 5000);
        }

        listen();
        return () => { abort.abort(); clearTimeout(retry); };
    }, [userId]);

    function dismiss(id: string) {
        setNotices((prev) => prev.filter((n) => n._id !== id));
        apiClient.delete(`/api/events/notifications/${id}`).catch(() => {});
    }

    if (!userId || notices.length === 0) return null;
    return (
        <div className="live-toasts" role="status">
            {notices.map((n) => (
                <div key={n._id} className="invite-card live-toast">
                    <span>{n.message}</span>
                    <button type="button" className="ai-panel-close" onClick={() => dismiss(n._id)} aria-label="Dismiss">×</button>
                </div>
            ))}
        </div>
    );
}
