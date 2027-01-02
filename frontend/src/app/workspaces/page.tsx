"use client";

import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import RequireAuth from "@/components/RequireAuth";
import { apiClient, ApiError } from "@/lib/apiClient";
import { useAuth } from "@/context/AuthContext";
import Invitations from "@/components/Invitations";
import SparkleIcon from "@/components/icons/SparkleIcon";

interface Workspace {
    id: string;
    name: string;
    description?: string | null;
    role: "owner" | "editor" | "viewer";
}

function initialsFor(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) return "?";
    const words = trimmed.split(/\s+/);
    if (words.length >= 2) {
        return (words[0][0] + words[1][0]).toUpperCase();
    }
    return trimmed.slice(0, 2).toUpperCase();
}

function WorkspacesContent() {
    const { user, logout } = useAuth();
    const [formOpen, setFormOpen] = useState(false);
    const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);

    const [liveVersion, setLiveVersion] = useState(0);
    useEffect(() => {
        const onUpdate = () => setLiveVersion((v) => v + 1);
        window.addEventListener("live-update", onUpdate);
        return () => window.removeEventListener("live-update", onUpdate);
    }, []);

    const [version, setVersion] = useState(0); // bumps after joining a workspace

    useEffect(() => {
        let cancelled = false;
        apiClient
            .get<{ workspaces: Workspace[] }>("/api/workspaces")
            .then((res) => {
                if (!cancelled) setWorkspaces(res.workspaces);
            })
            .catch((err) => {
                if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load workspaces.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [version, liveVersion]);

    async function handleCreate(e: FormEvent) {
        e.preventDefault();
        if (!name.trim()) return;
        setCreating(true);
        setCreateError(null);
        try {
            const res = await apiClient.post<{ workspace: Workspace }>("/api/workspaces", {
                name: name.trim(),
                description: description.trim() || undefined,
            });
            setWorkspaces((prev) => [...prev, res.workspace]);
            setName("");
            setFormOpen(false);
            setDescription("");
        } catch (err) {
            setCreateError(err instanceof ApiError ? err.message : "Failed to create workspace.");
        } finally {
            setCreating(false);
        }
    }

    if (loading) return <p className="muted" style={{ padding: "3rem" }}>Loading workspaces…</p>;

    const showForm = formOpen || workspaces.length === 0;

    return (
        <>
            <header className="app-bar">
                <div className="sidebar-brand" style={{ padding: 0, border: "none" }}>
                    <div className="sidebar-logo"><SparkleIcon /></div>
                    <span className="sidebar-brand-name">IntelliNote</span>
                </div>
                <div className="app-bar-user">
                    <span className="muted">{user?.displayName || user?.email}</span>
                    <button type="button" className="btn-secondary" onClick={logout}>Log out</button>
                </div>
            </header>

            <Invitations onAccepted={() => setVersion((v) => v + 1)} />

            <main className="page-container">
                <h1>Your workspaces</h1>
                <p className="muted">Each workspace has its own notes, folders and members.</p>
                {error && <p className="error-text">{error}</p>}

                <div className="workspace-grid">
                    {workspaces.map((w) => (
                        <Link key={w.id} href={`/workspaces/${w.id}`} className="workspace-card">
                            <div className="workspace-card-icon">{initialsFor(w.name)}</div>
                            <div className="workspace-card-body">
                                <div className="workspace-card-name">{w.name}</div>
                                <div className="workspace-card-desc">{w.description || "No description"}</div>
                            </div>
                            <span className={`role-badge role-${w.role}`}>{w.role}</span>
                        </Link>
                    ))}
                    {!showForm && (
                        <button type="button" className="workspace-card workspace-new" onClick={() => setFormOpen(true)}>
                            + New workspace
                        </button>
                    )}
                </div>

                {showForm && (
                    <form onSubmit={handleCreate} className="workspace-new-form">
                        <div>
                            <label htmlFor="ws-name">Name</label>
                            <input id="ws-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bio 201 study group" required autoFocus />
                        </div>
                        <div>
                            <label htmlFor="ws-desc">Description</label>
                            <input id="ws-desc" type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" />
                        </div>
                        <button type="submit" className="btn-primary" disabled={creating}>
                            {creating ? "Creating…" : "Create workspace"}
                        </button>
                        {workspaces.length > 0 && (
                            <button type="button" className="btn-secondary" onClick={() => setFormOpen(false)}>Cancel</button>
                        )}
                        {createError && <p className="error-text">{createError}</p>}
                    </form>
                )}
            </main>
        </>
    );
}

export default function WorkspacesPage() {
    return (
        <RequireAuth>
            <WorkspacesContent />
        </RequireAuth>
    );
}