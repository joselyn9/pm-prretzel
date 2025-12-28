// frontend/app/projects/[id]/documents/ProjectDocumentsClient.tsx
"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
    fetchProjectFileDocuments,
    uploadProjectFile,
    deleteProjectFile,
    type ProjectDocument,
} from "@/app/lib/apiClient";

interface ProjectDocumentsClientProps {
    projectId: string;
}

export default function ProjectDocumentsClient({
    projectId,
}: ProjectDocumentsClientProps) {
    const router = useRouter();
    const [files, setFiles] = useState<ProjectDocument[]>([]);
    const [fileToUpload, setFileToUpload] = useState<File | null>(null);
    const [fileIsRagEnabled, setFileIsRagEnabled] = useState(true);
    const [loading, setLoading] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // ---------- HELPERS ----------
    function formatSize(bytes?: number | null): string {
        if (!bytes || bytes <= 0) return "";
        if (bytes < 1024) return `${bytes} B`;
        const kb = bytes / 1024;
        if (kb < 1024) return `${kb.toFixed(1)} KB`;
        const mb = kb / 1024;
        return `${mb.toFixed(1)} MB`;
    }

    async function loadFiles() {
        if (!projectId) return;

        setLoading(true);
        setError(null);

        try {
            const data = await fetchProjectFileDocuments(projectId);
            setFiles(data);
        } catch (err: any) {
            console.error(err);
            setError(err?.message ?? "Failed to load project documents.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        void loadFiles();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [projectId]);

    // ---------- FILE UPLOAD ----------
    async function handleUpload(e: React.FormEvent) {
        e.preventDefault();
        if (!fileToUpload) return;

        setUploading(true);
        setError(null);

        try {
            const uploaded = await uploadProjectFile(
                projectId,
                fileToUpload,
                fileIsRagEnabled
            );
            setFiles((prev) => [uploaded, ...prev]);
            setFileToUpload(null);
            setFileIsRagEnabled(true);
        } catch (err: any) {
            console.error(err);
            setError(err?.message ?? "Failed to upload file.");
        } finally {
            setUploading(false);
        }
    }

    // ---------- FILE DELETE ----------
    async function handleDelete(documentId: string) {
        if (!confirm("Delete this file? This cannot be undone.")) return;

        setError(null);
        try {
            await deleteProjectFile(projectId, documentId);
            setFiles((prev) => prev.filter((f) => f.id !== documentId));
        } catch (err: any) {
            console.error(err);
            setError(err?.message ?? "Failed to delete file.");
        }
    }

    return (
        <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8 bg-[#FDFBF7] dark:bg-[#141B41]">
            <div
                className="
                    w-full max-w-5xl flex flex-col overflow-hidden
                    rounded-3xl border bg-white shadow-xl
                    border-[#E2D7C8]
                    dark:border-[#452103] dark:bg-[#141B41]/95
                "
            >
                {/* Header with Back Button */}
                <header
                    className="
                        px-5 py-4 flex items-center gap-3
                        border-b border-[#E2D7C8] bg-white/95
                        dark:border-[#452103] dark:bg-[#141B41]
                    "
                >
                    {/* Back Button */}
                    <button
                        type="button"
                        onClick={() => router.push(`/projects/${projectId}`)}
                        className="
                            inline-flex items-center justify-center
                            h-7 w-7 rounded-full shrink-0
                            border border-[#E2D7C8] bg-white
                            text-[#141B41]
                            hover:bg-[#FDFBF7]
                            shadow-sm
                            transition-colors
                            dark:border-[#452103]
                            dark:bg-[#141B41]
                            dark:text-slate-100
                            dark:hover:bg-[#141B41]/80
                        "
                        aria-label="Back to project overview"
                        title="Back to project overview"
                    >
                        <ArrowLeft size={18} />
                    </button>

                    {/* Header Text */}
                    <div className="flex-1 min-w-0">
                        <p className="text-[10px] uppercase tracking-[0.2em] text-[#452103]/80 dark:text-[#FFC857]/80">
                            Project Files
                        </p>
                        <h1 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                            Document Cabinet
                        </h1>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                            Upload drawings, photos, specs, and signed docs for{" "}
                            <span className="font-semibold">this job only</span>.
                        </p>
                    </div>

                    {/* Project ID Badge */}
                    <div className="hidden sm:block text-[10px] text-slate-500 dark:text-slate-400 font-mono shrink-0">
                        Project:{" "}
                        <span className="text-[#177E89] dark:text-[#FFC857]">
                            {projectId}
                        </span>
                    </div>
                </header>

                {/* Body */}
                <div
                    className="
                        flex-1 overflow-y-auto px-4 py-4
                        bg-[#FDFBF7]
                        dark:bg-gradient-to-b dark:from-[#141B41] dark:to-[#141B41]
                    "
                >
                    {/* Error banner */}
                    {error && (
                        <div
                            className="
                                mb-3 rounded-xl px-3 py-2 text-xs
                                border border-[#FC814A]/70 bg-[#FC814A]/10 text-[#452103]
                                dark:border-[#FC814A]/80 dark:bg-[#FC814A]/15 dark:text-[#FFC857]
                            "
                        >
                            {error}
                        </div>
                    )}

                    <div className="grid gap-4 lg:grid-cols-[1.1fr,1.6fr] items-start">
                        {/* Upload panel */}
                        <section
                            className="
                                rounded-2xl p-4
                                border border-[#E2D7C8] bg-white
                                dark:border-[#452103] dark:bg-[#141B41]
                            "
                        >
                            <h2 className="text-sm font-semibold mb-2 text-[#141B41] dark:text-slate-50">
                                Upload files to this project
                            </h2>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mb-3">
                                Treat this like your digital job folder. Plans, RFIs,
                                signed change orders, punch lists, photos, whatever
                                matters for this address.
                            </p>

                            <form onSubmit={handleUpload} className="space-y-3">
                                <input
                                    type="file"
                                    onChange={(e) =>
                                        setFileToUpload(e.target.files?.[0] ?? null)
                                    }
                                    className="
                                        block w-full text-[11px] text-slate-700
                                        file:mr-3 file:rounded-lg file:border-0 file:bg-[#177E89]
                                        file:px-3 file:py-1.5 file:text-[11px] file:font-semibold file:text-white
                                        hover:file:bg-[#125f66]
                                        dark:text-slate-200
                                    "
                                />

                                <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                                    <input
                                        type="checkbox"
                                        checked={fileIsRagEnabled}
                                        onChange={(e) =>
                                            setFileIsRagEnabled(e.target.checked)
                                        }
                                        className="h-3 w-3 rounded border-slate-400"
                                    />
                                    Enable for RAG (assistant can use this file as
                                    context in the future)
                                </label>

                                <div className="flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={uploading || !fileToUpload}
                                        className="
                                            rounded-xl px-4 py-2 text-xs font-semibold shadow-md
                                            bg-[#177E89] text-white hover:bg-[#125f66]
                                            disabled:opacity-50 disabled:cursor-not-allowed
                                            transition-colors
                                        "
                                    >
                                        {uploading ? "Uploading…" : "Upload File"}
                                    </button>
                                </div>
                            </form>

                            <div className="mt-3 border-t border-dashed border-[#E2D7C8] dark:border-[#452103]/60 pt-2">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    RAG doucments are important for the AI agent to understand the context of the project and provide more accurate responses.
                                </p>
                            </div>
                        </section>

                        {/* Files list */}
                        <section
                            className="
                                rounded-2xl p-4 flex-1
                                border border-[#E2D7C8] bg-white
                                dark:border-[#452103] dark:bg-[#141B41]
                            "
                        >
                            <div className="flex items-center justify-between mb-2">
                                <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                                    Files in this project
                                </h2>
                                {loading && (
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Loading…
                                    </span>
                                )}
                            </div>

                            {files.length === 0 && !loading && (
                                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                    No files yet. Upload your first plan, photo, or
                                    document on the left to start building this
                                    project's cabinet.
                                </p>
                            )}

                            <div className="mt-3 space-y-2">
                                {files.map((file) => (
                                    <article
                                        key={file.id}
                                        className="
                                            rounded-xl px-3 py-2 text-xs
                                            border border-[#E2D7C8] bg-[#FDFBF7]
                                            dark:border-[#452103] dark:bg-[#141B41]/80
                                        "
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <h3 className="font-semibold text-[13px] text-[#141B41] dark:text-slate-50 truncate">
                                                        {file.file_name}
                                                    </h3>
                                                    {file.is_rag_enabled && (
                                                        <span className="inline-flex items-center rounded-full bg-[#177E89]/10 text-[#177E89] px-2 py-[2px] text-[9px] font-semibold">
                                                            RAG
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-400">
                                                    {file.mime_type}
                                                    {file.size_bytes
                                                        ? ` • ${formatSize(
                                                            file.size_bytes
                                                        )}`
                                                        : ""}
                                                    {file.uploaded_by_name
                                                        ? ` • Uploaded by ${file.uploaded_by_name}`
                                                        : ""}
                                                </p>
                                                {file.url && (
                                                    <a
                                                        href={file.url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="mt-1 inline-flex text-[10px] text-[#177E89] hover:underline dark:text-[#FFC857]"
                                                    >
                                                        Download / Open
                                                    </a>
                                                )}
                                            </div>
                                            <div className="flex flex-col items-end gap-1">
                                                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                                    {file.created_at
                                                        ? new Date(
                                                            file.created_at
                                                        ).toLocaleString()
                                                        : ""}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleDelete(file.id)
                                                    }
                                                    className="
                                                        rounded-lg px-2 py-1 text-[10px]
                                                        border border-[#FC814A]/80 text-[#452103] bg-[#FC814A]/10
                                                        hover:bg-[#FC814A]/25
                                                        dark:border-[#FC814A]/90 dark:bg-[#FC814A]/15 dark:text-[#FFC857]
                                                        dark:hover:bg-[#FC814A]/30
                                                    "
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
}