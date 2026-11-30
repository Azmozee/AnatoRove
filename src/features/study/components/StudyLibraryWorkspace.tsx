"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  VETERINARY_SUBJECTS,
  type AuthUser,
  type DailyQuotaStatus,
  type StudyDocumentItem,
  type StudySetItem,
} from "@/domain/study/types";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  EditIcon,
  FolderIcon,
  ResetIcon,
  SearchIcon,
  StudyIcon,
  TrashIcon,
  UploadIcon,
  UserIcon,
} from "@/features/atlas/components/BrandIcons";
import { StudyAuthGate } from "./StudyAuthGate";

interface ActiveUploadProgress {
  localId: string;
  filename: string;
  percent: number;
  status: "uploading" | "done" | "error";
  message?: string;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatResetTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      month: "short",
      day: "numeric",
    }).format(new Date(iso));
  } catch {
    return "Midnight (Asia/Manila)";
  }
}

export function StudyLibraryWorkspace() {
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(false);

  const [documents, setDocuments] = useState<StudyDocumentItem[]>([]);
  const [studySets, setStudySets] = useState<StudySetItem[]>([]);
  const [quota, setQuota] = useState<DailyQuotaStatus | null>(null);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [studySetFilter, setStudySetFilter] = useState("all");

  const [uploadSubject, setUploadSubject] = useState<string>("Canine Anatomy");
  const [uploadStudySetId, setUploadStudySetId] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);
  const [activeUploads, setActiveUploads] = useState<ActiveUploadProgress[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Study Set modal state
  const [createSetOpen, setCreateSetOpen] = useState(false);
  const [newSetTitle, setNewSetTitle] = useState("");
  const [newSetSubject, setNewSetSubject] = useState<string>("Canine Anatomy");

  // Rename / Edit document inline modal
  const [editingDoc, setEditingDoc] = useState<StudyDocumentItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editSetId, setEditSetId] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      const res = await fetch("/api/study/documents", { cache: "no-store" });
      if (res.status === 401) {
        setUser(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        documents: StudyDocumentItem[];
        studySets: StudySetItem[];
        quota: DailyQuotaStatus;
      };
      setDocuments(data.documents ?? []);
      setStudySets(data.studySets ?? []);
      setQuota(data.quota ?? null);
    } finally {
      setLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { user?: AuthUser | null; readiness?: { geminiConfigured?: boolean } }) => {
        if (!active) return;
        setUser(data.user ?? null);
        setGeminiConfigured(Boolean(data.readiness?.geminiConfigured));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      void loadLibrary();
    }
  }, [user, loadLibrary]);

  // Poll automatically while any document is processing
  const hasProcessingDocs = useMemo(
    () => documents.some((d) => d.status === "processing" || d.status === "uploading"),
    [documents]
  );

  useEffect(() => {
    if (!user || !hasProcessingDocs) return;
    const timer = window.setInterval(() => {
      void loadLibrary();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [user, hasProcessingDocs, loadLibrary]);

  const uploadSingleFile = useCallback(
    (file: File): Promise<void> => {
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const idempotencyKey = `upload-${localId}-${file.size}`;

      setActiveUploads((prev) => [
        { localId, filename: file.name, percent: 0, status: "uploading" },
        ...prev,
      ]);

      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/study/documents");
        xhr.setRequestHeader("x-idempotency-key", idempotencyKey);

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
            setActiveUploads((prev) =>
              prev.map((item) =>
                item.localId === localId ? { ...item, percent: pct } : item
              )
            );
          }
        };

        xhr.onload = () => {
          let payload: {
            error?: string;
            message?: string;
            duplicate?: boolean;
            quota?: DailyQuotaStatus;
          } = {};
          try {
            payload = JSON.parse(xhr.responseText);
          } catch {
            // ignore
          }

          if (xhr.status >= 200 && xhr.status < 300) {
            if (payload.quota) setQuota(payload.quota);
            if (payload.duplicate && payload.message) {
              setNotice(payload.message);
            }
            setActiveUploads((prev) =>
              prev.map((item) =>
                item.localId === localId
                  ? {
                      ...item,
                      percent: 100,
                      status: "done",
                      message: payload.duplicate
                        ? "Already in your library (no credit used)"
                        : "Uploaded — extracting pages & figures",
                    }
                  : item
              )
            );
          } else {
            const errMsg = payload.error ?? `Upload failed (${xhr.status}).`;
            setErrorBanner(errMsg);
            setActiveUploads((prev) =>
              prev.map((item) =>
                item.localId === localId
                  ? { ...item, status: "error", message: errMsg }
                  : item
              )
            );
          }
          resolve();
        };

        xhr.onerror = () => {
          const msg = "Upload interrupted due to a network error. No daily credit was consumed.";
          setErrorBanner(msg);
          setActiveUploads((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? { ...item, status: "error", message: msg }
                : item
            )
          );
          resolve();
        };

        const formData = new FormData();
        formData.append("file", file);
        formData.append("subject", uploadSubject);
        if (uploadStudySetId) {
          formData.append("studySetId", uploadStudySetId);
        }
        formData.append("idempotencyKey", idempotencyKey);
        xhr.send(formData);
      });
    },
    [uploadSubject, uploadStudySetId]
  );

  const handleSelectedFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      setErrorBanner(null);
      setNotice(null);

      const remaining = quota?.uploadsRemainingToday ?? 3;
      if (remaining <= 0) {
        setErrorBanner(
          `You have reached your daily limit of ${quota?.maxDailyUploads ?? 3} new PDF uploads today. Previously uploaded PDFs remain ready to study.`
        );
        return;
      }

      const maxBytes = quota?.maxPdfSizeBytes ?? 50 * 1024 * 1024;
      const accepted: File[] = [];
      for (const file of files) {
        if (!file.name.toLowerCase().endsWith(".pdf")) {
          setErrorBanner(`"${file.name}" is not a PDF file and was skipped.`);
          continue;
        }
        if (file.size > maxBytes) {
          setErrorBanner(
            `"${file.name}" exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB per-file limit.`
          );
          continue;
        }
        accepted.push(file);
      }

      if (accepted.length > remaining) {
        setNotice(
          `Only ${remaining} upload ${remaining === 1 ? "slot remains" : "slots remain"} today. Uploading the first ${remaining} PDF(s).`
        );
      }

      for (const file of accepted.slice(0, remaining)) {
        await uploadSingleFile(file);
      }
      await loadLibrary();
    },
    [quota, uploadSingleFile, loadLibrary]
  );

  const handleCreateStudySet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newSetTitle.trim().length < 2) return;
    setErrorBanner(null);
    const res = await fetch("/api/study/sets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newSetTitle.trim(), subject: newSetSubject }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorBanner(data.error ?? "Could not create study set.");
      return;
    }
    setNewSetTitle("");
    setCreateSetOpen(false);
    await loadLibrary();
  };

  const handleSaveDocumentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setErrorBanner(null);
    const res = await fetch(`/api/study/documents/${editingDoc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: editTitle.trim(),
        subject: editSubject,
        studySetId: editSetId || null,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorBanner(data.error ?? "Failed to update document.");
      return;
    }
    setEditingDoc(null);
    await loadLibrary();
  };

  const handleDeleteDocument = async (doc: StudyDocumentItem) => {
    const ok = window.confirm(
      `Delete "${doc.title}"? This removes the private PDF, extracted figures, summaries, and saved question bank for this document. Deleting an accepted PDF does not restore today's upload allowance.`
    );
    if (!ok) return;
    setErrorBanner(null);
    const res = await fetch(`/api/study/documents/${doc.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setErrorBanner(data.error ?? "Could not delete document.");
      return;
    }
    await loadLibrary();
  };

  const handleRetryDocument = async (docId: string) => {
    setErrorBanner(null);
    const res = await fetch(`/api/study/documents/${docId}/retry`, {
      method: "POST",
    });
    if (!res.ok) {
      setErrorBanner("Could not retry processing right now.");
      return;
    }
    await loadLibrary();
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setDocuments([]);
    setStudySets([]);
    setQuota(null);
  };

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (subjectFilter !== "all" && doc.subject !== subjectFilter) return false;
      if (studySetFilter === "unassigned" && doc.studySetId !== null) return false;
      if (
        studySetFilter !== "all" &&
        studySetFilter !== "unassigned" &&
        doc.studySetId !== studySetFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.originalFilename.toLowerCase().includes(q) ||
        doc.subject.toLowerCase().includes(q)
      );
    });
  }, [documents, searchQuery, subjectFilter, studySetFilter]);

  const studySetsById = useMemo(
    () => new Map(studySets.map((s) => [s.id, s])),
    [studySets]
  );

  if (loadingAuth) {
    return (
      <div className="ar-study-page">
        <p className="ar-page-lead">Loading your study space...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="ar-study-page">
        <header className="ar-study-header">
          <div className="ar-study-header-copy">
            <h1 className="ar-page-title">Your study materials</h1>
            <p className="ar-page-lead">
              Turn your lecture PDFs into personalized study sessions.
            </p>
          </div>
        </header>
        <StudyAuthGate onAuthenticated={(u) => setUser(u)} />
      </div>
    );
  }

  const uploadsUsed = quota?.uploadsUsedToday ?? 0;
  const maxUploads = quota?.maxDailyUploads ?? 3;
  const storageUsedMb = ((quota?.storageUsedBytes ?? 0) / (1024 * 1024)).toFixed(1);
  const storageQuotaMb = Math.round((quota?.storageQuotaBytes ?? 1073741824) / (1024 * 1024));

  return (
    <div className="ar-study-page" data-testid="study-library-page">
      <header className="ar-study-header">
        <div className="ar-study-header-copy">
          <h1 className="ar-page-title">Your study materials</h1>
          <p className="ar-page-lead">
            Turn your lecture PDFs into personalized study sessions.
          </p>
        </div>

        <div className="ar-study-account-bar">
          <span className="ar-study-user-pill">
            <UserIcon size={14} />
            <span>{user.displayName}</span>
          </span>
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={handleLogout}
            data-testid="study-logout-btn"
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Minimal Daily Quota & Storage Indicator */}
      <section className="ar-study-quota-strip" aria-label="Daily upload quota">
        <div className="ar-study-quota-primary">
          <span className="ar-tabular" data-testid="study-quota-indicator">
            PDF uploads today: <strong>{uploadsUsed} of {maxUploads}</strong>
          </span>
          <span className="ar-study-quota-meta ar-tabular">
            Storage: {storageUsedMb} MB / {storageQuotaMb} MB
          </span>
        </div>
        <div className="ar-study-quota-meta">
          {quota
            ? `Resets ${formatResetTime(quota.nextResetIso, quota.timezone)} (${quota.timezone}) · Saved summaries & question banks never expire`
            : "Max 50 MB and 500 pages per PDF"}
        </div>
      </section>

      {!geminiConfigured && (
        <div className="ar-study-quota-strip" role="status">
          <span className="ar-study-quota-meta">
            Gemini API key is not configured on this server. You can upload, process, view PDFs,
            annotate figures, and practice saved question banks; fresh AI generation requires
            configuring <code>GEMINI_API_KEY</code>.
          </span>
        </div>
      )}

      {/* Drag-and-Drop PDF Uploader */}
      <section
        className={`ar-upload-dropzone ${isDragging ? "is-dragging" : ""}`}
        aria-label="Upload lecture PDFs"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleSelectedFiles(e.dataTransfer.files);
          }
        }}
        data-testid="study-upload-dropzone"
      >
        <div className="ar-upload-dropzone-top">
          <div className="ar-upload-dropzone-copy">
            <span className="ar-module-icon" aria-hidden="true">
              <UploadIcon size={20} />
            </span>
            <div>
              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                Upload lecture PDFs
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--color-text-secondary)" }}>
                Drag and drop PDF files here or browse from your device. Up to 50 MB and 500 pages per PDF.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleSelectedFiles(e.target.files);
                e.target.value = "";
              }
            }}
            data-testid="study-file-input"
          />

          <button
            type="button"
            className="ar-btn ar-btn-primary"
            disabled={(quota?.uploadsRemainingToday ?? 3) <= 0}
            onClick={() => fileInputRef.current?.click()}
            data-testid="study-select-pdf-btn"
          >
            <UploadIcon size={16} />
            <span>Select PDF files</span>
          </button>
        </div>

        <div className="ar-upload-controls-row">
          <label className="ar-config-field">
            <span className="ar-config-label">Subject</span>
            <select
              className="ar-config-select"
              value={uploadSubject}
              onChange={(e) => setUploadSubject(e.target.value)}
              data-testid="upload-subject-select"
            >
              {VETERINARY_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </label>

          <label className="ar-config-field">
            <span className="ar-config-label">Study set (optional · max 3 PDFs)</span>
            <select
              className="ar-config-select"
              value={uploadStudySetId}
              onChange={(e) => setUploadStudySetId(e.target.value)}
            >
              <option value="">No study set</option>
              {studySets.map((set) => (
                <option
                  key={set.id}
                  value={set.id}
                  disabled={set.documentCount >= (quota?.maxStudySetPdfs ?? 3)}
                >
                  {set.title} ({set.documentCount}/{quota?.maxStudySetPdfs ?? 3})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="ar-btn ar-btn-secondary"
            onClick={() => setCreateSetOpen(true)}
            data-testid="create-study-set-btn"
          >
            <FolderIcon size={15} />
            <span>New study set</span>
          </button>
        </div>

        {activeUploads.length > 0 && (
          <div className="ar-upload-progress-list" aria-live="polite">
            {activeUploads.slice(0, 4).map((item) => (
              <div key={item.localId} className="ar-upload-progress-row">
                <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                  <strong>{item.filename}</strong>
                  <span className="ar-tabular">
                    {item.status === "uploading"
                      ? `Uploading ${item.percent}%`
                      : item.message}
                  </span>
                </div>
                {item.status === "uploading" && (
                  <div className="ar-progress-track">
                    <div className="ar-progress-fill" style={{ width: `${item.percent}%` }} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {errorBanner && (
        <div className="ar-config-warning" role="alert" data-testid="study-error-banner">
          <AlertTriangleIcon size={16} />
          <span>{errorBanner}</span>
        </div>
      )}

      {notice && (
        <div className="ar-study-quota-strip" role="status" data-testid="study-notice-banner">
          <span>{notice}</span>
        </div>
      )}

      {/* Search, Subject Filter, and Study Set Filter */}
      <section className="ar-study-toolbar" aria-label="Filter study documents">
        <div style={{ position: "relative", flex: "1 1 260px", display: "flex", alignItems: "center" }}>
          <span style={{ position: "absolute", left: "10px", color: "var(--color-text-secondary)", pointerEvents: "none" }}>
            <SearchIcon size={15} />
          </span>
          <input
            type="search"
            className="ar-input"
            style={{ paddingLeft: "34px" }}
            placeholder="Search by document title, filename, or subject..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search study documents"
            data-testid="study-search-input"
          />
        </div>

        <select
          className="ar-config-select"
          style={{ width: "auto", minWidth: "180px" }}
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          aria-label="Filter by subject"
          data-testid="study-subject-filter"
        >
          <option value="all">All subjects</option>
          {VETERINARY_SUBJECTS.map((subj) => (
            <option key={subj} value={subj}>
              {subj}
            </option>
          ))}
        </select>

        {studySets.length > 0 && (
          <select
            className="ar-config-select"
            style={{ width: "auto", minWidth: "180px" }}
            value={studySetFilter}
            onChange={(e) => setStudySetFilter(e.target.value)}
            aria-label="Filter by study set"
          >
            <option value="all">All study sets</option>
            <option value="unassigned">Unassigned PDFs</option>
            {studySets.map((set) => (
              <option key={set.id} value={set.id}>
                {set.title} ({set.documentCount})
              </option>
            ))}
          </select>
        )}
      </section>

      {/* Document Library List */}
      <section aria-label="Document library" className="ar-study-doc-list" data-testid="study-doc-list">
        {loadingLibrary && documents.length === 0 ? (
          <div className="ar-config-panel">
            <p className="ar-page-lead" style={{ margin: 0 }}>
              Loading your uploaded documents...
            </p>
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="ar-config-panel" data-testid="study-empty-state">
            <p style={{ margin: 0, fontWeight: 600 }}>
              {documents.length === 0
                ? "No lecture PDFs uploaded yet."
                : "No documents match your current search or filter."}
            </p>
            <p className="ar-page-lead" style={{ margin: "4px 0 0", fontSize: "13.5px" }}>
              Upload a veterinary lecture PDF above (anatomy, physiology, histology, pathology,
              pharmacology, or nutrition) to generate summaries, mock exams, and identification practice.
            </p>
          </div>
        ) : (
          filteredDocuments.map((doc) => {
            const set = doc.studySetId ? studySetsById.get(doc.studySetId) : null;
            return (
              <article
                key={doc.id}
                className="ar-study-doc-card"
                data-testid={`study-doc-card-${doc.id}`}
              >
                <div className="ar-study-doc-main">
                  <div className="ar-study-doc-title-row">
                    <StudyIcon size={17} />
                    <h3 className="ar-study-doc-title">{doc.title}</h3>
                    <span className={`ar-status-pill is-${doc.status}`}>
                      {doc.status === "ready"
                        ? "Ready"
                        : doc.status === "processing"
                          ? "Processing"
                          : doc.status === "uploading"
                            ? "Uploading"
                            : "Failed"}
                    </span>
                  </div>

                  <div className="ar-study-doc-meta">
                    <span>{doc.subject}</span>
                    <span>·</span>
                    <span>{doc.originalFilename}</span>
                    <span>·</span>
                    <span className="ar-tabular">{doc.pageCount} pages</span>
                    <span>·</span>
                    <span className="ar-tabular">{formatFileSize(doc.fileSizeBytes)}</span>
                    <span>·</span>
                    <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                    {set && (
                      <>
                        <span>·</span>
                        <span>Set: {set.title}</span>
                      </>
                    )}
                    {doc.status === "ready" && (
                      <>
                        <span>·</span>
                        <span className="ar-tabular">
                          {doc.questionBankCount ?? 0} saved Qs
                        </span>
                      </>
                    )}
                  </div>

                  {doc.status === "processing" && (
                    <div style={{ marginTop: "6px", maxWidth: "420px" }}>
                      <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginBottom: "4px" }}>
                        {doc.processingStage} ({doc.processingProgress}%)
                      </div>
                      <div className="ar-progress-track">
                        <div
                          className="ar-progress-fill"
                          style={{ width: `${doc.processingProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {doc.status === "failed" && doc.errorMessage && (
                    <p style={{ margin: "4px 0 0", fontSize: "12.5px", color: "var(--color-error)" }}>
                      {doc.errorMessage}
                    </p>
                  )}
                </div>

                <div className="ar-study-doc-actions">
                  {doc.status === "ready" && (
                    <Link
                      href={`/study/${doc.id}`}
                      className="ar-btn ar-btn-primary ar-btn-sm"
                      data-testid={`open-doc-${doc.id}`}
                    >
                      <span>Open</span>
                      <ArrowRightIcon size={14} />
                    </Link>
                  )}
                  {doc.status === "failed" && (
                    <button
                      type="button"
                      className="ar-btn ar-btn-secondary ar-btn-sm"
                      onClick={() => handleRetryDocument(doc.id)}
                    >
                      <ResetIcon size={14} />
                      <span>Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="ar-btn ar-btn-secondary ar-btn-sm"
                    onClick={() => {
                      setEditingDoc(doc);
                      setEditTitle(doc.title);
                      setEditSubject(doc.subject);
                      setEditSetId(doc.studySetId ?? "");
                    }}
                    aria-label={`Rename ${doc.title}`}
                  >
                    <EditIcon size={14} />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    className="ar-btn ar-btn-ghost ar-btn-sm"
                    onClick={() => handleDeleteDocument(doc)}
                    aria-label={`Delete ${doc.title}`}
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Create Study Set Modal */}
      {createSetOpen && (
        <div
          className="ar-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Create study set"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateSetOpen(false);
          }}
        >
          <div className="ar-confirm-modal">
            <h2 className="ar-confirm-title">Create study set</h2>
            <p className="ar-confirm-body">
              Group up to 3 related lecture PDFs for combined summaries and mock examinations.
            </p>
            <form className="ar-form-stack" onSubmit={handleCreateStudySet}>
              <label className="ar-config-field">
                <span className="ar-config-label">Study set name</span>
                <input
                  type="text"
                  className="ar-input"
                  required
                  minLength={2}
                  maxLength={120}
                  value={newSetTitle}
                  onChange={(e) => setNewSetTitle(e.target.value)}
                  placeholder="e.g. Midterm 1 — Canine Osteology"
                />
              </label>
              <label className="ar-config-field">
                <span className="ar-config-label">Subject</span>
                <select
                  className="ar-config-select"
                  value={newSetSubject}
                  onChange={(e) => setNewSetSubject(e.target.value)}
                >
                  {VETERINARY_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </label>
              <div className="ar-confirm-actions">
                <button
                  type="button"
                  className="ar-btn ar-btn-secondary"
                  onClick={() => setCreateSetOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="ar-btn ar-btn-primary">
                  Create set
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename / Organize Document Modal */}
      {editingDoc && (
        <div
          className="ar-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit study document"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingDoc(null);
          }}
        >
          <div className="ar-confirm-modal">
            <h2 className="ar-confirm-title">Edit document details</h2>
            <form className="ar-form-stack" onSubmit={handleSaveDocumentEdit}>
              <label className="ar-config-field">
                <span className="ar-config-label">Document title</span>
                <input
                  type="text"
                  className="ar-input"
                  required
                  maxLength={140}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </label>
              <label className="ar-config-field">
                <span className="ar-config-label">Subject</span>
                <select
                  className="ar-config-select"
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                >
                  {VETERINARY_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ar-config-field">
                <span className="ar-config-label">Study set</span>
                <select
                  className="ar-config-select"
                  value={editSetId}
                  onChange={(e) => setEditSetId(e.target.value)}
                >
                  <option value="">No study set</option>
                  {studySets.map((set) => (
                    <option key={set.id} value={set.id}>
                      {set.title} ({set.documentCount}/{quota?.maxStudySetPdfs ?? 3})
                    </option>
                  ))}
                </select>
              </label>
              <div className="ar-confirm-actions">
                <button
                  type="button"
                  className="ar-btn ar-btn-secondary"
                  onClick={() => setEditingDoc(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="ar-btn ar-btn-primary">
                  Save changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
