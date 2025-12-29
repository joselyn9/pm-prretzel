// app/projects/[projectId]/messages/page.tsx
"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import {
    ArrowLeft,
    Paperclip,
    Smile,
    ImageIcon,
    FileIcon,
    SendHorizonal,
    Globe2,
    MoreVertical,
    Sparkles,
    RefreshCw,
    X,
    Upload,
} from "lucide-react";

import {
    fetchProjectById,
    fetchProjectMessages,
    sendProjectMessage,
    markProjectMessagesRead,
    type ProjectSummary,
    type ProjectMessage,
    type ProjectMessageAttachment,
} from "@/app/lib/apiClient";

type ProjectWithName = ProjectSummary & {
    project_name?: string | null;
};

type PendingAttachment = {
    id: string;
    file: File;
    preview?: string;
    uploading: boolean;
    uploaded: boolean;
    error?: string;
    serverData?: {
        id: string;
        storage_url: string;
        file_name: string;
        file_type: string;
        file_size: number;
    };
};

type ChatMessage = {
    id: string;
    senderName: string;
    senderRole?: string;
    isMe: boolean;
    isAI?: boolean;
    text: string;
    translatedText?: string;
    showTranslated?: boolean;
    createdAt: string;
    attachments?: ProjectMessageAttachment[];
};

export default function ProjectChatPage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const projectId = params?.id as string;

    const [project, setProject] = useState<ProjectWithName | null>(null);
    const [loadingProject, setLoadingProject] = useState(true);
    const [projectError, setProjectError] = useState<string | null>(null);

    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [loading, setLoading] = useState(true);
    const [inputValue, setInputValue] = useState("");
    const [isSending, setIsSending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [showGifPanel, setShowGifPanel] = useState(false);
    const [autoRefresh, setAutoRefresh] = useState(true);
    const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const messageEndRef = useRef<HTMLDivElement | null>(null);
    const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

    console.log('🔍 Full params object:', params);
    console.log('🔍 projectId extracted:', projectId);


    // ---------- SCROLL TO BOTTOM ----------
    const scrollToBottom = () => {
        messageEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages.length]);

    // ---------- LOAD PROJECT INFO ----------
    useEffect(() => {
        if (!projectId) return;

        let cancelled = false;

        async function loadProject() {
            try {
                setLoadingProject(true);
                setProjectError(null);
                const proj = await fetchProjectById(projectId);
                if (!cancelled) {
                    setProject(proj as ProjectWithName);
                }
            } catch (err: any) {
                console.error("Failed to load project:", err);
                if (!cancelled) {
                    setProjectError(err?.message || "Failed to load project.");
                }
            } finally {
                if (!cancelled) {
                    setLoadingProject(false);
                }
            }
        }

        loadProject();

        return () => {
            cancelled = true;
        };
    }, [projectId]);

    // ---------- LOAD MESSAGES ----------
    const loadMessages = useCallback(async (silent = false) => {
        if (!projectId) return;
        if (!silent) setLoading(true);
        setError(null);

        try {
            const data = await fetchProjectMessages(projectId, { limit: 100 });

            const chatMessages: ChatMessage[] = data.slice().reverse().map((msg: ProjectMessage) => {
                const isAI = msg.message_type === "assistant" || msg.sender_name === "AI Shadow";

                return {
                    id: msg.id,
                    senderName: msg.sender_name || "Unknown",
                    senderRole: isAI ? "AI Assistant" : undefined,
                    isMe: msg.sender_id !== null,
                    isAI: isAI,
                    text: msg.content,
                    createdAt: msg.created_at,
                    attachments: msg.attachments || [],
                };
            });

            setMessages(chatMessages);

            if (!silent) {
                setTimeout(scrollToBottom, 100);
            }
        } catch (err: any) {
            setError(err.message ?? "Failed to load messages.");
        } finally {
            if (!silent) setLoading(false);
        }
    }, [projectId]);

    useEffect(() => {
        if (!projectId) return;
        loadMessages();
        markProjectMessagesRead(projectId).catch(() => { });
    }, [projectId, loadMessages]);

    useEffect(() => {
        if (!autoRefresh || !projectId) return;

        pollIntervalRef.current = setInterval(() => {
            loadMessages(true);
        }, 5000);

        return () => {
            if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
            }
        };
    }, [autoRefresh, projectId, loadMessages]);

    // ---------- FILE UPLOAD ----------
    function handleOpenFilePicker() {
        fileInputRef.current?.click();
    }

    async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        const newAttachments: PendingAttachment[] = Array.from(files).map((file) => ({
            id: `temp-${Date.now()}-${Math.random()}`,
            file,
            preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
            uploading: false,
            uploaded: false,
        }));

        setPendingAttachments(prev => [...prev, ...newAttachments]);
        e.target.value = ""; // Reset input

        // Upload files immediately
        for (const attachment of newAttachments) {
            await uploadFile(attachment);
        }
    }

    async function uploadFile(attachment: PendingAttachment) {
        // Update status to uploading
        // ADD THIS CHECK! ⭐
        if (!projectId) {
            console.error('❌ No project ID for upload');
            setPendingAttachments(prev =>
                prev.map(a => a.id === attachment.id
                    ? { ...a, error: 'Project ID missing' }
                    : a
                )
            );
            return;
        }
        setPendingAttachments(prev =>
            prev.map(a => a.id === attachment.id ? { ...a, uploading: true } : a)
        );

        try {
            const formData = new FormData();
            formData.append('file', attachment.file);

            const response = await fetch(
                `/api/projects/${projectId}/messages/upload`,
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${localStorage.getItem('pretzel_access_token')}`,
                    },
                    body: formData,
                }
            );

            if (!response.ok) {
                throw new Error('Upload failed');
            }

            const data = await response.json();

            // Update with server data
            setPendingAttachments(prev =>
                prev.map(a => a.id === attachment.id
                    ? { ...a, uploading: false, uploaded: true, serverData: data }
                    : a
                )
            );
        } catch (err: any) {
            console.error('Upload error:', err);
            setPendingAttachments(prev =>
                prev.map(a => a.id === attachment.id
                    ? { ...a, uploading: false, error: err.message || 'Upload failed' }
                    : a
                )
            );
        }
    }

    function removePendingAttachment(attachmentId: string) {
        setPendingAttachments(prev => prev.filter(a => a.id !== attachmentId));
    }

    // ---------- EMOJI & GIF ----------
    function handleAddEmoji(emoji: string) {
        setInputValue((prev) => prev + emoji);
        setShowEmojiPicker(false);
    }

    function handleToggleGifPanel() {
        setShowGifPanel((prev) => !prev);
    }

    // ---------- TRANSLATION ----------
    function handleToggleTranslate(messageId: string) {
        setMessages((prev) =>
            prev.map((m) => {
                if (m.id !== messageId) return m;

                if (!m.translatedText) {
                    return {
                        ...m,
                        translatedText: `[Translated] ${m.text}`,
                        showTranslated: true,
                    };
                }

                return {
                    ...m,
                    showTranslated: !m.showTranslated,
                };
            })
        );
    }

    // ---------- SEND MESSAGE ----------
    async function handleSend(e: React.FormEvent) {
        e.preventDefault();

        // ADD THIS CHECK FIRST! ⭐
        if (!projectId) {
            console.error('❌ No project ID available');
            setError('Project ID not available. Please refresh the page.');
            return;
        }

        const hasText = inputValue.trim().length > 0;
        const hasAttachments = pendingAttachments.some(a => a.uploaded);

        if (!hasText && !hasAttachments) return;

        // Check if any uploads are still in progress
        if (pendingAttachments.some(a => a.uploading)) {
            setError("Please wait for uploads to complete");
            return;
        }
        // ⭐ ADD THIS DEBUG:
        const token = localStorage.getItem('pretzel_access_token');
        console.log('🔑 Token exists?', !!token);
        console.log('🔑 Token value:', token ? token.substring(0, 20) + '...' : 'null');

        if (!token) {
            setError('Not logged in. Please log in again.');
            return;
        }
        try {
            setIsSending(true);
            const text = inputValue.trim() || "";

            // Get uploaded attachment IDs
            const attachmentIds = pendingAttachments
                .filter(a => a.uploaded && a.serverData)
                .map(a => a.serverData!.id);

            const response = await fetch(
                `/api/projects/${projectId}/messages/with-attachments`,
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${localStorage.getItem('pretzel_access_token')}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        content: text || null,
                        attachment_ids: attachmentIds,
                    }),
                }
            );
            console.log('📤 Request headers:', {
                hasAuth: !!localStorage.getItem('pretzel_access_token'),
                tokenPrefix: localStorage.getItem('pretzel_access_token')?.substring(0, 20),
            });

            if (!response.ok) {
                throw new Error('Failed to send message');
            }

            const msg = await response.json();

            const newMessage: ChatMessage = {
                id: msg.id,
                senderName: msg.sender_name || "You",
                senderRole: undefined,
                isMe: true,
                isAI: false,
                text: msg.content,
                createdAt: msg.created_at,
                attachments: msg.attachments || [],
            };

            setMessages((prev) => [...prev, newMessage]);
            setInputValue("");
            setPendingAttachments([]);

            setTimeout(scrollToBottom, 100);
            setTimeout(() => loadMessages(true), 2000);
        } catch (err: any) {
            console.error("Failed to send message", err);
            setError(err.message || "Failed to send message");
        } finally {
            setIsSending(false);
        }
    }

    // ---------- FORCE AI RESPONSE ----------
    async function handleForceAIResponse(messageId: string) {
        try {
            const response = await fetch(
                `/api/projects/${projectId}/messages/${messageId}/ai-force-respond`,
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${localStorage.getItem('pretzel_access_token')}`,
                    },
                }
            );

            if (response.ok) {
                setTimeout(() => loadMessages(true), 500);
            }
        } catch (err) {
            console.error('Failed to get AI response:', err);
        }
    }

    // ---------- RENDER ATTACHMENT ----------
    function renderAttachment(att: ProjectMessageAttachment) {
        const fileType = att.file_type?.toLowerCase() || '';
        const isImage = fileType.startsWith('image/');
        const isVideo = fileType.startsWith('video/');

        if (isImage && att.storage_url) {
            return (
                <div
                    key={att.id}
                    className="rounded-xl overflow-hidden border border-[#E2D7C8] dark:border-[#452103]"
                >
                    <img
                        src={att.storage_url}
                        alt={att.file_name}
                        className="max-h-64 w-full object-cover"
                    />
                </div>
            );
        }

        if (isVideo && att.storage_url) {
            return (
                <div
                    key={att.id}
                    className="rounded-xl overflow-hidden border border-[#E2D7C8] dark:border-[#452103]"
                >
                    <video
                        src={att.storage_url}
                        controls
                        className="max-h-64 w-full object-cover"
                    />
                </div>
            );
        }

        return (
            <a
                key={att.id}
                href={att.storage_url || "#"}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-[#177E89] px-3 py-1 text-xs text-[#177E89] hover:bg-[#EFF5F6] dark:border-[#FFC857] dark:text-[#FFC857] dark:hover:bg-[#1c284f]"
            >
                <FileIcon className="h-3 w-3" />
                <span className="truncate max-w-[160px]">
                    {att.file_name}
                </span>
            </a>
        );
    }

    function renderMessageBody(msg: ChatMessage) {
        const textToShow = msg.showTranslated && msg.translatedText
            ? msg.translatedText
            : msg.text;

        return (
            <>
                <p className="whitespace-pre-wrap break-words text-sm">
                    {textToShow}
                </p>

                {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mt-2 space-y-2">
                        {msg.attachments.map(att => renderAttachment(att))}
                    </div>
                )}
            </>
        );
    }

    // ---------- RENDER ----------
    return (
        <div className="flex w-full justify-center px-0 md:px-4 py-0 md:py-4 bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50">
            <div className="w-full max-w-5xl flex flex-col h-[100vh] md:h-[calc(100vh-2rem)] md:rounded-2xl md:border md:border-[#E2D7C8] md:bg-white md:dark:border-[#452103] md:dark:bg-[#141B41] shadow-none md:shadow-sm">

                {/* Header */}
                <header className="flex items-center justify-between px-3 md:px-4 py-3 border-b border-[#E2D7C8] dark:border-[#452103] bg-white/90 dark:bg-[#141B41]/95 backdrop-blur sticky top-0 z-10">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => router.push(`/projects/${projectId}`)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E2D7C8] text-[#141B41] hover:bg-[#FDFBF7] dark:border-[#452103] dark:text-slate-50 dark:hover:bg-[#1b234a]"
                        >
                            <ArrowLeft className="h-4 w-4" />
                        </button>
                        <div>
                            <p className="text-[10px] uppercase tracking-[0.25em] text-[#452103]/80 dark:text-[#FFC857]/80">
                                PROJECT CHAT
                            </p>
                            <h1 className="text-sm md:text-base font-semibold flex items-center gap-2">
                                {loadingProject ? "Loading…" : project?.project_name || project?.name || "Project"}
                            </h1>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                Team chat • AI Shadow responds when needed
                                <Sparkles className="w-3 h-3 text-[#177E89]" />
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setAutoRefresh(!autoRefresh)}
                            className={`hidden md:inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] transition-colors ${autoRefresh
                                ? 'border-[#177E89] text-[#177E89] bg-[#177E89]/10'
                                : 'border-[#E2D7C8] text-slate-600 hover:bg-[#FDFBF7] dark:border-[#452103] dark:text-slate-200'
                                }`}
                        >
                            <RefreshCw className={`h-3 w-3 ${autoRefresh ? 'animate-spin' : ''}`} />
                            <span>{autoRefresh ? 'Live' : 'Paused'}</span>
                        </button>
                        <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E2D7C8] text-slate-600 hover:bg-[#FDFBF7] dark:border-[#452103] dark:text-slate-200 dark:hover:bg-[#1b234a]">
                            <MoreVertical className="h-4 w-4" />
                        </button>
                    </div>
                </header>

                {/* Messages area */}
                <div className="flex-1 overflow-y-auto px-2 md:px-4 py-3 bg-[#F5F0E6]/70 dark:bg-[#141B41]/80">
                    {loading && <div className="text-center text-slate-500 dark:text-slate-400 py-4">Loading messages…</div>}
                    {error && !loading && <div className="text-center text-[#FC814A] py-4">{error}</div>}

                    <div className="mx-auto max-w-3xl space-y-4">
                        {messages.map((msg) => {
                            const isMe = msg.isMe;
                            const isAI = msg.isAI || false;

                            return (
                                <div key={msg.id} className={`flex w-full group ${isMe ? "justify-end" : "justify-start"}`}>
                                    <div className={`max-w-[85%] md:max-w-[70%] rounded-2xl px-3 py-2.5 shadow-sm text-xs relative ${isAI ? "bg-[#177E89]/10 dark:bg-[#177E89]/20 border-2 border-[#177E89]/40 rounded-bl-sm" :
                                        isMe ? "bg-[#177E89] text-white rounded-br-sm" :
                                            "bg-white dark:bg-[#141B41] text-[#141B41] dark:text-slate-50 border border-[#E2D7C8] dark:border-[#452103] rounded-bl-sm"
                                        }`}>
                                        <div className="flex justify-between items-baseline gap-2 mb-1">
                                            <div className="flex items-center gap-2">
                                                {isAI && <Sparkles className="h-3 w-3 text-[#177E89]" />}
                                                <span className={`font-semibold text-[11px] ${isAI ? 'text-[#177E89]' : ''}`}>
                                                    {msg.senderName}
                                                </span>
                                                {msg.senderRole && (
                                                    <span className={`text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded-full ${isAI ? "bg-[#177E89]/20 text-[#177E89]" :
                                                        isMe ? "bg-white/15 text-white/90" : "bg-[#177E89]/10 text-[#177E89]"
                                                        }`}>
                                                        {msg.senderRole}
                                                    </span>
                                                )}
                                            </div>
                                            <span className={`text-[9px] ${isMe ? "text-white/70" : "text-slate-400 dark:text-slate-500"}`}>
                                                {new Date(msg.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                                            </span>
                                        </div>

                                        <div className="text-[13px]">{renderMessageBody(msg)}</div>

                                        <div className="mt-2 flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-2 text-[10px] opacity-80">
                                                <button type="button" className={`inline-flex items-center justify-center h-5 w-5 rounded-full ${isMe || isAI ? "bg-white/15 hover:bg-white/25 text-white" : "bg-[#F5F0E6] hover:bg-[#E9DECF] text-slate-700 dark:bg-[#1c284f] dark:hover:bg-[#223062] dark:text-slate-100"
                                                    }`}>🙂</button>
                                                <button type="button" className={`inline-flex items-center justify-center h-5 w-5 rounded-full ${isMe || isAI ? "bg-white/15 hover:bg-white/25 text-white" : "bg-[#F5F0E6] hover:bg-[#E9DECF] text-slate-700 dark:bg-[#1c284f] dark:hover:bg-[#223062] dark:text-slate-100"
                                                    }`}>❤️</button>
                                            </div>

                                            <div className="flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => handleToggleTranslate(msg.id)}
                                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] border ${isMe || isAI ? "border-white/40 text-white/90 hover:bg-white/10" : "border-[#E2D7C8] text-slate-600 hover:bg-[#F5F0E6] dark:border-[#452103] dark:text-slate-200 dark:hover:bg-[#1c284f]"
                                                        }`}
                                                >
                                                    <Globe2 className="h-3 w-3" />
                                                    <span>{msg.showTranslated ? "Original" : "Translate"}</span>
                                                </button>

                                                {!isAI && (
                                                    <button
                                                        onClick={() => handleForceAIResponse(msg.id)}
                                                        className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] border border-[#177E89]/40 text-[#177E89] hover:bg-[#177E89]/10 transition-all"
                                                    >
                                                        <Sparkles className="h-3 w-3" />
                                                        <span>Ask AI</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}

                        <div ref={messageEndRef} />
                    </div>
                </div>

                {/* GIF Panel */}
                {showGifPanel && (
                    <div className="border-t border-[#E2D7C8] dark:border-[#452103] bg-white dark:bg-[#141B41] px-3 md:px-4 py-2">
                        <div className="mx-auto max-w-3xl">
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                                GIF search coming soon 😄
                            </p>
                            <div className="h-20 rounded-xl border border-dashed border-[#E2D7C8] dark:border-[#452103] flex items-center justify-center text-[11px] text-slate-500 dark:text-slate-400">
                                GIF panel placeholder
                            </div>
                        </div>
                    </div>
                )}

                {/* Composer */}
                <form onSubmit={handleSend} className="border-t border-[#E2D7C8] dark:border-[#452103] bg-white dark:bg-[#141B41]">
                    {/* Pending attachments preview */}
                    {pendingAttachments.length > 0 && (
                        <div className="px-3 md:px-4 pt-2 flex flex-wrap gap-2">
                            {pendingAttachments.map(att => (
                                <div key={att.id} className="relative inline-block">
                                    {att.preview ? (
                                        <img src={att.preview} alt={att.file.name} className="h-16 w-16 object-cover rounded-lg border border-[#E2D7C8]" />
                                    ) : (
                                        <div className="h-16 w-16 flex items-center justify-center bg-[#F5F0E6] rounded-lg border border-[#E2D7C8]">
                                            <FileIcon className="h-6 w-6 text-slate-600" />
                                        </div>
                                    )}
                                    {att.uploading && (
                                        <div className="absolute inset-0 bg-black/50 rounded-lg flex items-center justify-center">
                                            <Upload className="h-4 w-4 text-white animate-pulse" />
                                        </div>
                                    )}
                                    {att.error && (
                                        <div className="absolute inset-0 bg-red-500/50 rounded-lg flex items-center justify-center text-white text-[8px] p-1 text-center">
                                            Error
                                        </div>
                                    )}
                                    {!att.uploading && !att.error && (
                                        <button
                                            type="button"
                                            onClick={() => removePendingAttachment(att.id)}
                                            className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-[#FC814A] text-white text-xs flex items-center justify-center hover:bg-[#e5743f]"
                                        >
                                            <X className="h-3 w-3" />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="mx-auto max-w-3xl flex items-end gap-2 border border-[#E2D7C8] dark:border-[#452103] rounded-2xl mx-3 md:mx-4 my-2 px-2 py-1.5">
                        <div className="flex flex-col gap-1">
                            <button type="button" onClick={handleOpenFilePicker} className="inline-flex items-center justify-center h-8 w-8 rounded-full text-slate-600 hover:bg-[#F5F0E6] dark:text-slate-200 dark:hover:bg-[#1c284f]" title="Attach files">
                                <Paperclip className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => setShowEmojiPicker((prev) => !prev)} className="inline-flex items-center justify-center h-8 w-8 rounded-full text-slate-600 hover:bg-[#F5F0E6] dark:text-slate-200 dark:hover:bg-[#1c284f]">
                                <Smile className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={handleToggleGifPanel} className="inline-flex items-center justify-center h-8 w-8 rounded-full text-slate-600 hover:bg-[#F5F0E6] dark:text-slate-200 dark:hover:bg-[#1c284f]">
                                <ImageIcon className="h-4 w-4" />
                            </button>
                        </div>

                        <div className="flex-1 flex flex-col gap-1">
                            <textarea
                                rows={1}
                                value={inputValue}
                                onChange={(e) => setInputValue(e.target.value)}
                                placeholder="Type a message... Mention @ai for help"
                                className="w-full resize-none bg-transparent text-sm text-[#141B41] dark:text-slate-50 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                        e.preventDefault();
                                        handleSend(e as any);
                                    }
                                }}
                            />

                            {showEmojiPicker && (
                                <div className="mt-1 inline-flex flex-wrap gap-1 rounded-xl border border-[#E2D7C8] bg-white px-2 py-1 text-base dark:border-[#452103] dark:bg-[#141B41]">
                                    {["😀", "😎", "🔥", "👍", "✅", "🚧", "🏗️", "📐", "💪", "🎯"].map(emo => (
                                        <button key={emo} type="button" onClick={() => handleAddEmoji(emo)} className="px-1 hover:bg-[#F5F0E6] rounded">
                                            {emo}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="flex flex-col items-end gap-1">
                            <button
                                type="submit"
                                disabled={isSending || (!inputValue.trim() && !pendingAttachments.some(a => a.uploaded))}
                                className="inline-flex items-center gap-1 rounded-full bg-[#177E89] text-white px-3 py-1.5 text-[11px] font-medium hover:bg-[#145c65] disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <span>{isSending ? "Sending…" : "Send"}</span>
                                <SendHorizonal className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" className="inline-flex items-center gap-1 rounded-full border border-[#E2D7C8] px-2 py-0.5 text-[10px] text-slate-600 hover:bg-[#F5F0E6] dark:border-[#452103] dark:text-slate-200 dark:hover:bg-[#1c284f]">
                                <Globe2 className="h-3 w-3" />
                                <span>Translate</span>
                            </button>
                        </div>

                        <input
                            ref={fileInputRef}
                            type="file"
                            multiple
                            accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
                            className="hidden"
                            onChange={handleFilesSelected}
                        />
                    </div>
                </form>
            </div>
        </div>
    );
}