"use client";

import { useCallback, useEffect, useRef, useState, FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/context/AuthContext";
import ConfirmDialog from "@/components/ConfirmDialog";
import SparkleIcon from "@/components/icons/SparkleIcon";
interface FolderNode {
    id: string;
    name: string;
    parentFolderId: string | null;
}
interface DocNode {
    id: string;
    title: string;
    folderId: string | null;
}

function FolderIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" style={{ flexShrink: 0 }}>
            <path d="M2 4.3C2 3.6 2.6 3 3.3 3H6.3L7.6 4.5H12.7C13.4 4.5 14 5.1 14 5.8V11.2C14 11.9 13.4 12.5 12.7 12.5H3.3C2.6 12.5 2 11.9 2 11.2V4.3Z" />
        </svg>
    );
}

function DocIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" style={{ flexShrink: 0 }}>
            <path d="M4 2.5H9.3L12 5.2V13.5H4V2.5Z" />
            <path d="M9.1 2.5V5.2H11.8" />
        </svg>
    );
}

export default function WorkspaceSidebar({ workspaceId }: { workspaceId: string }) {
    const params = useParams<{ documentId?: string }>();
    const activeDocumentId = params?.documentId;
    const { user, logout } = useAuth();

    const [workspaceName, setWorkspaceName] = useState<string | null>(null);
    const [memberCount, setMemberCount] = useState<number | null>(null);

    const [foldersByParent, setFoldersByParent] = useState<Record<string, FolderNode[]>>({});
    const [docsByParent, setDocsByParent] = useState<Record<string, DocNode[]>>({});
    const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
    const [loadingKeys, setLoadingKeys] = useState<Set<string>>(new Set());
    const loadedKeysRef = useRef<Set<string>>(new Set());

    // Root-level "+" create menu — folder or document, always created at
    // workspace root regardless of what's expanded, per the reference layout.
    const [createMenuOpen, setCreateMenuOpen] = useState(false);
    const [creatingType, setCreatingType] = useState<'folder' | 'document' | null>(null);
    const [createName, setCreateName] = useState("");
    const [createSubmitting, setCreateSubmitting] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);
    const createMenuRef = useRef<HTMLDivElement | null>(null);

    const loadChildren = useCallback((parentKey: string) => {
        if (loadedKeysRef.current.has(parentKey)) return;
        loadedKeysRef.current.add(parentKey);

        Promise.resolve().then(() => {
            setLoadingKeys((prev) => new Set(prev).add(parentKey));
        });

        Promise.all([
            apiClient.get<{ folders: FolderNode[] }>(`/api/workspaces/${workspaceId}/folders?parentId=${parentKey}`),
            apiClient.get<{ documents: DocNode[] }>(`/api/workspaces/${workspaceId}/documents?folderId=${parentKey}`),
        ])
            .then(([folderRes, docRes]) => {
                setFoldersByParent((prev) => ({ ...prev, [parentKey]: folderRes.folders }));
                setDocsByParent((prev) => ({ ...prev, [parentKey]: docRes.documents }));
            })
            .catch(() => {
                loadedKeysRef.current.delete(parentKey);
            })
            .finally(() => {
                setLoadingKeys((prev) => { const next = new Set(prev); next.delete(parentKey); return next; });
            });
    }, [workspaceId]);

    useEffect(() => {
        loadChildren('root');
        apiClient
            .get<{ workspace: { name: string; memberCount: number } }>(`/api/workspaces/${workspaceId}`)
            .then((res) => {
                setWorkspaceName(res.workspace.name);
                setMemberCount(res.workspace.memberCount);
            })
            .catch(() => { /* non-critical — sidebar still works without the name */ });
    }, [workspaceId, loadChildren]);

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
                setCreateMenuOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        function reload() {
            loadedKeysRef.current.clear();
            ['root', ...expandedFolders].forEach(loadChildren);
            apiClient.get<{ workspace: { memberCount: number } }>(`/api/workspaces/${workspaceId}`)
                .then((res) => setMemberCount(res.workspace.memberCount))
                .catch(() => {});
        }
        window.addEventListener('tree-changed', reload);
        return () => window.removeEventListener('tree-changed', reload);
    }, [expandedFolders, loadChildren, workspaceId]);

    // The folder new items go into; null means the top level.
    const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);

    // Clicking the row opens the folder's page; the arrow only shows or hides its contents.
    function clickFolder(id: string, name: string) {
        setSelected({ id, name });
        router.push(`/workspaces/${workspaceId}?folderId=${id}`);
        if (!expandedFolders.has(id)) toggleFolder(id);
    }

    // Right-click menu and the dialog it opens.
    type Item = { type: 'folders' | 'documents'; id: string; name: string };
    const router = useRouter();
    const [menu, setMenu] = useState<(Item & { x: number; y: number }) | null>(null);
    const [dialog, setDialog] = useState<(Item & { action: 'rename' | 'archive' | 'delete' }) | null>(null);
    const [role, setRole] = useState<string | null>(null);

    useEffect(() => {
        apiClient.get<{ role: string }>(`/api/workspaces/${workspaceId}/members/me`)
            .then((res) => setRole(res.role))
            .catch(() => setRole(null));
    }, [workspaceId]);

    function openMenu(e: React.MouseEvent, item: Item) {
        if (role !== 'owner' && role !== 'editor') return; // viewers keep the browser menu
        e.preventDefault();
        setMenu({ ...item, x: e.clientX, y: Math.min(e.clientY, window.innerHeight - 140) });
    }

    async function runDialog(value: string) {
        if (!dialog) return;
        const { type, id, action } = dialog;
        const url = `/api/workspaces/${workspaceId}/${type}/${id}`;
        if (action === 'rename') {
            await apiClient.patch(url, type === 'folders' ? { name: value } : { title: value });
            return;
        }
        await apiClient.delete(action === 'delete' ? `${url}/permanent` : url);
        if (selected?.id === id) setSelected(null);
        if (activeDocumentId === id) router.push(`/workspaces/${workspaceId}`);
    }

    // Drag a note or folder onto a folder, or onto empty space for the top level.
    const canEdit = role === 'owner' || role === 'editor';
    const DRAG = 'application/x-intellinote';
    const [dropKey, setDropKey] = useState<string | null>(null);
    const [moveError, setMoveError] = useState('');

    async function move(item: Item, target: string | null) {
        if (item.id === target) return;
        setMoveError('');
        try {
            await apiClient.patch(
                `/api/workspaces/${workspaceId}/${item.type}/${item.id}`,
                item.type === 'folders' ? { parentFolderId: target } : { folderId: target },
            );
        } catch (err) {
            setMoveError(err instanceof Error ? err.message : "Couldn't move that.");
        }
    }

    const dragProps = (item: Item) => ({
        draggable: canEdit,
        onDragStart: (e: React.DragEvent) => e.dataTransfer.setData(DRAG, JSON.stringify(item)),
        onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key !== 'Delete' || !canEdit) return;
            e.preventDefault();
            setDialog({ ...item, action: role === 'owner' ? 'delete' : 'archive' });
        },
    });

    const dropProps = (target: string | null) => ({
        onDragOver: (e: React.DragEvent) => {
            if (!canEdit || !e.dataTransfer.types.includes(DRAG)) return;
            e.preventDefault();
            e.stopPropagation();
            setDropKey(target ?? 'root');
        },
        onDragLeave: () => setDropKey(null),
        onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setDropKey(null);
            const data = e.dataTransfer.getData(DRAG);
            if (data) move(JSON.parse(data), target);
        },
    });

    // Resizable width, remembered in this browser.
    const [width, setWidth] = useState(260);
    const clampWidth = (x: number) => Math.min(420, Math.max(220, x));

    useEffect(() => {
        const saved = Number(localStorage.getItem('sidebar-width'));
        if (saved) setWidth(clampWidth(saved));
    }, []);

    function toggleFolder(folderId: string) {
        setExpandedFolders((prev) => {
            const next = new Set(prev);
            if (next.has(folderId)) next.delete(folderId);
            else next.add(folderId);
            return next;
        });
        loadChildren(folderId);
    }

    function startCreate(type: 'folder' | 'document') {
        setCreatingType(type);
        setCreateMenuOpen(false);
        setCreateName("");
        setCreateError(null);
    }

    // Deliberately doesn't touch the POST response — refetches root via the
    // already-confirmed GET endpoints instead, so a wrong guess about the
    // create response shape can't silently break the list.
    async function submitCreate(e: FormEvent) {
        e.preventDefault();
        const name = createName.trim();
        if (!name || !creatingType) return;

        setCreateSubmitting(true);
        setCreateError(null);
        try {
            if (creatingType === 'folder') {
                await apiClient.post(`/api/workspaces/${workspaceId}/folders`, { name, parentFolderId: selected?.id ?? null });
            } else {
                await apiClient.post(`/api/workspaces/${workspaceId}/documents`, { title: name, folderId: selected?.id ?? null });
            }
            setCreatingType(null);
            setCreateName("");
        } catch {
            setCreateError("Couldn't create it — try again.");
        } finally {
            setCreateSubmitting(false);
        }
    }

    function renderLevel(parentKey: string, depth: number) {
        const folders = foldersByParent[parentKey] ?? [];
        const docs = docsByParent[parentKey] ?? [];
        const isLoadingThisLevel = loadingKeys.has(parentKey);

        return (
            <>
                {folders.map((folder) => {
                    const isOpen = expandedFolders.has(folder.id);
                    const childrenLoading = loadingKeys.has(folder.id) && foldersByParent[folder.id] === undefined;
                    return (
                        <div key={folder.id} className={dropKey === folder.id ? 'drop-target' : undefined} {...dropProps(folder.id)}>
                            <button
                                className={`sidebar-row ${selected?.id === folder.id ? 'selected' : ''}`}
                                aria-expanded={isOpen}
                                {...dragProps({ type: 'folders', id: folder.id, name: folder.name })}
                                style={{ paddingLeft: 10 + depth * 14 }}
                                onClick={() => clickFolder(folder.id, folder.name)}
                                onContextMenu={(e) => openMenu(e, { type: 'folders', id: folder.id, name: folder.name })}
                            >
                                <span
                                    className="sidebar-chevron"
                                    title={isOpen ? 'Collapse' : 'Expand'}
                                    onClick={(e) => { e.stopPropagation(); toggleFolder(folder.id); }}
                                >
                                    {isOpen ? '▾' : '▸'}
                                </span>
                                <FolderIcon />
                                <span className="sidebar-row-label">{folder.name}</span>
                            </button>
                            {isOpen && (
                                <div style={{ position: "relative" }}>
                                    {childrenLoading
                                        ? <div className="sidebar-loading" style={{ paddingLeft: 24 + depth * 14 }}>Loading…</div>
                                        : renderLevel(folder.id, depth + 1)}
                                    <span className="sidebar-guide" style={{ left: 16 + depth * 14 }} />
                                </div>
                            )}
                        </div>
                    );
                })}

                {docs.map((doc) => (
                    <Link
                        key={doc.id}
                        {...dragProps({ type: 'documents', id: doc.id, name: doc.title || 'Untitled' })}
                        href={`/workspaces/${workspaceId}/documents/${doc.id}`}
                        className={`sidebar-doc ${doc.id === activeDocumentId ? 'active' : ''}`}
                        style={{ paddingLeft: 28 + depth * 14 }}
                        onContextMenu={(e) => openMenu(e, { type: 'documents', id: doc.id, name: doc.title || 'Untitled' })}
                    >
                        <DocIcon />
                        <span className="sidebar-row-label">{doc.title || 'Untitled'}</span>
                    </Link>
                ))}

                {!isLoadingThisLevel && depth > 0 && folders.length === 0 && docs.length === 0 && (
                    <div className="sidebar-empty" style={{ paddingLeft: 24 + depth * 14 }}>Empty</div>
                )}
            </>
        );
    }

    return (
        <aside style={{ position: "relative", width, flexShrink: 0, borderRight: "1px solid var(--border)", background: "var(--surface)", display: "flex", flexDirection: "column" }}>
            <div className="sidebar-brand">
                <div className="sidebar-logo"><SparkleIcon /></div>
                <span className="sidebar-brand-name">IntelliNote</span>
            </div>

            <Link href="/workspaces" className="sidebar-back">← All workspaces</Link>
            <Link href={`/workspaces/${workspaceId}`} className="sidebar-ws">
                <span className="sidebar-ws-name">{workspaceName ?? '…'}</span>
                <span className="muted">{memberCount != null && `${memberCount} member${memberCount === 1 ? '' : 's'}`}</span>
            </Link>

            <div className="sidebar-workspace-row">
                <button type="button" className="sidebar-notes-label section-label" onClick={() => { setSelected(null); router.push(`/workspaces/${workspaceId}`); }} title="Go to the top level">
                    Contents
                </button>
                <div ref={createMenuRef} style={{ position: "relative" }}>
                    <button
                        className="sidebar-add-btn"
                        onClick={() => setCreateMenuOpen((v) => !v)}
                        title="New folder or document"
                        aria-label="New folder or document"
                    >
                        +
                    </button>
                    {createMenuOpen && (
                        <div className="sidebar-create-menu">
                            <span className="sidebar-create-target">In {selected?.name ?? 'top level'}</span>
                            <button onClick={() => startCreate('folder')}>New folder</button>
                            <button onClick={() => startCreate('document')}>New document</button>
                        </div>
                    )}
                </div>
            </div>

            {creatingType && (
                <form onSubmit={submitCreate} className="sidebar-create-form">
                    <input
                        autoFocus
                        value={createName}
                        onChange={(e) => setCreateName(e.target.value)}
                        placeholder={`${creatingType === 'folder' ? 'Folder' : 'Note'} in ${selected?.name ?? 'top level'}`}
                        disabled={createSubmitting}
                    />
                    <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.4rem" }}>
                        <button type="submit" className="btn-primary" disabled={createSubmitting || !createName.trim()} style={{ flex: 1 }}>
                            {createSubmitting ? 'Creating…' : 'Create'}
                        </button>
                        <button type="button" className="btn-secondary" onClick={() => setCreatingType(null)}>
                            Cancel
                        </button>
                    </div>
                    {createError && <p className="error-text" style={{ marginTop: "0.3rem" }}>{createError}</p>}
                </form>
            )}

            <div className={`sidebar-tree ${dropKey === 'root' ? 'drop-target' : ''}`} {...dropProps(null)}>
                {moveError && <p className="error-text" style={{ fontSize: 12 }}>{moveError}</p>}
                {renderLevel('root', 0)}
            </div>

            <div className="sidebar-footer sidebar-user">
                <span className="avatar-circle" style={{ background: 'var(--accent)' }}>
                    {(user?.displayName || user?.email || '?').slice(0, 2).toUpperCase()}
                </span>
                <span className="sidebar-user-name">{user?.displayName || user?.email}</span>
                <button type="button" className="text-action" onClick={logout}>Log out</button>
            </div>

            {menu && (
                <div className="context-backdrop" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }}>
                    <div className="item-menu context-menu" style={{ left: menu.x, top: menu.y }}>
                        <button onClick={() => setDialog({ ...menu, action: 'rename' })}>Rename</button>
                        <button onClick={() => setDialog({ ...menu, action: 'archive' })}>Archive</button>
                        {role === 'owner' && (
                            <button className="text-action-danger" onClick={() => setDialog({ ...menu, action: 'delete' })}>Delete</button>
                        )}
                    </div>
                </div>
            )}

            {dialog && (
                <ConfirmDialog
                    title={dialog.action === 'rename' ? 'Rename' : `${dialog.action === 'delete' ? 'Delete' : 'Archive'} "${dialog.name}"?`}
                    message={
                        dialog.action === 'rename' ? undefined
                            : dialog.action === 'archive' ? (dialog.type === 'folders' ? 'All notes and subfolders inside are archived too.' : 'You can restore it from archived items.')
                            : dialog.type === 'folders' ? 'All subfolders and notes inside will be deleted for good.' : 'Everything in this note will be deleted for good.'
                    }
                    confirmLabel={dialog.action === 'rename' ? 'Save' : dialog.action === 'delete' ? 'Delete' : 'Archive'}
                    danger={dialog.action === 'delete'}
                    initialValue={dialog.action === 'rename' ? dialog.name : undefined}
                    onConfirm={runDialog}
                    onClose={() => setDialog(null)}
                />
            )}

            <div
                className="sidebar-resizer"
                title="Drag to resize. Double-click to reset."
                onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
                onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setWidth(clampWidth(e.clientX)); }}
                onPointerUp={(e) => localStorage.setItem('sidebar-width', String(clampWidth(e.clientX)))}
                onDoubleClick={() => { setWidth(260); localStorage.removeItem('sidebar-width'); }}
            />
        </aside>
    );
}