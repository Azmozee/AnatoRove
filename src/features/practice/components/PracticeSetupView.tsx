"use client";

import React from "react";
import Link from "next/link";
import type { AnatomyDiagram } from "@/domain/anatomy/types";
import {
  DIFFICULTY_OPTIONS,
  EXAM_TIMER_OPTIONS,
  QUESTION_COUNT_PRESETS,
  VISUAL_MODE_OPTIONS,
  type DifficultyFilter,
  type ExamConfig,
  type IdentificationConfig,
  type IdentificationFormatFilter,
  type PracticeMode,
  type PracticeRegionOption,
  type RegionFilter,
  type SystemFilter,
  type SystemOption,
  type VisualModeFilter,
} from "@/domain/practice/types";
import type {
  AuthUser,
  PdfExamMode,
  StudyDocumentItem,
  StudyQuestionType,
} from "@/domain/study/types";
import type { PracticeSessionRecord } from "@/features/offline/db";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  AtlasIcon,
  CheckCircleIcon,
  ClipboardCheckIcon,
  PracticeIcon,
  StudyIcon,
} from "@/features/atlas/components/BrandIcons";

export type PracticeSourceType = "atlas" | "pdf";

export interface PdfPracticeConfig {
  documentIds: string[];
  examMode: PdfExamMode;
  questionCount: number;
  difficulty: DifficultyFilter;
  topicFilter: string;
  pageRangeStart: string;
  pageRangeEnd: string;
  timerMinutes: number | null;
  examFormat: "multiple_choice" | "true_false" | "mixed";
  identModality: "mixed" | "visual" | "text";
}

export interface PdfBankSummaryStats {
  totalExamQuestions: number;
  totalIdentificationQuestions: number;
  unseenExamQuestions: number;
  incorrectExamQuestions: number;
  topics: string[];
  weakTopics: Array<{ topic: string; accuracy: number; attempts: number }>;
  exhausted: boolean;
}

interface PracticeSetupViewProps {
  source: PracticeSourceType;
  onSourceChange: (source: PracticeSourceType) => void;
  mode: PracticeMode;
  onModeChange: (mode: PracticeMode) => void;
  systemOptions: SystemOption[];
  regionOptions: PracticeRegionOption[];
  diagrams: AnatomyDiagram[];
  identConfig: IdentificationConfig;
  examConfig: ExamConfig;
  onChangeIdentConfig: (patch: Partial<IdentificationConfig>) => void;
  onChangeExamConfig: (patch: Partial<ExamConfig>) => void;
  availableCount: number;
  has3DCatalog: boolean;
  isOfflineMode: boolean;
  offlineDiagramIds: Set<string>;
  onStartIdentification: () => void;
  onStartExam: () => void;
  practiceHistory: PracticeSessionRecord[];
  // PDF Study Materials source props
  authUser: AuthUser | null;
  authChecked: boolean;
  readyPdfDocuments: StudyDocumentItem[];
  pdfConfig: PdfPracticeConfig;
  onChangePdfConfig: (patch: Partial<PdfPracticeConfig>) => void;
  pdfBankStats: PdfBankSummaryStats | null;
  pdfStarting: boolean;
  pdfError: string | null;
  onStartPdfSession: () => void;
}

const IDENT_FORMAT_OPTIONS: Array<{
  id: IdentificationFormatFilter;
  label: string;
}> = [
  { id: "mixed", label: "Mixed identification formats" },
  { id: "locate_on_diagram", label: "Select structure on diagram" },
  { id: "identify_highlighted", label: "Identify highlighted structure" },
  { id: "name_multiple_choice", label: "Choose name from options" },
];

const PDF_EXAM_MODES: Array<{ id: PdfExamMode; label: string }> = [
  { id: "mixed", label: "Mixed examination (adaptive)" },
  { id: "new_questions", label: "New questions (unseen first)" },
  { id: "weak_areas", label: "Focus on weak areas" },
  { id: "review_mistakes", label: "Review previous mistakes" },
  { id: "custom", label: "Custom examination" },
];

export function resolvePdfFormats(
  examFormat: PdfPracticeConfig["examFormat"]
): StudyQuestionType[] {
  if (examFormat === "true_false") return ["true_false"];
  if (examFormat === "multiple_choice") return ["multiple_choice"];
  return ["multiple_choice", "true_false", "conceptual", "application"];
}

export function PracticeSetupView({
  source,
  onSourceChange,
  mode,
  onModeChange,
  systemOptions,
  regionOptions,
  diagrams,
  identConfig,
  examConfig,
  onChangeIdentConfig,
  onChangeExamConfig,
  availableCount,
  has3DCatalog,
  isOfflineMode,
  offlineDiagramIds,
  onStartIdentification,
  onStartExam,
  practiceHistory,
  authUser,
  authChecked,
  readyPdfDocuments,
  pdfConfig,
  onChangePdfConfig,
  pdfBankStats,
  pdfStarting,
  pdfError,
  onStartPdfSession,
}: PracticeSetupViewProps) {
  const activeSystem: SystemFilter =
    mode === "identification" ? identConfig.system : examConfig.system;
  const activeRegion: RegionFilter =
    mode === "identification" ? identConfig.region : examConfig.region;
  const activeCount: number =
    mode === "identification"
      ? identConfig.questionCount
      : examConfig.questionCount;
  const activeDifficulty: DifficultyFilter =
    mode === "identification" ? identConfig.difficulty : examConfig.difficulty;

  const handleSystemChange = (nextSystem: SystemFilter) => {
    if (mode === "identification") {
      onChangeIdentConfig({ system: nextSystem, diagramId: null });
    } else {
      onChangeExamConfig({ system: nextSystem });
    }
  };

  const handleRegionChange = (nextRegion: RegionFilter) => {
    if (mode === "identification") {
      onChangeIdentConfig({ region: nextRegion, diagramId: null });
    } else {
      onChangeExamConfig({ region: nextRegion });
    }
  };

  const handleCountChange = (nextCount: number) => {
    if (mode === "identification") {
      onChangeIdentConfig({ questionCount: nextCount });
    } else {
      onChangeExamConfig({ questionCount: nextCount });
    }
  };

  const handleDifficultyChange = (nextDifficulty: DifficultyFilter) => {
    if (mode === "identification") {
      onChangeIdentConfig({ difficulty: nextDifficulty });
    } else {
      onChangeExamConfig({ difficulty: nextDifficulty });
    }
  };

  const countChoices = React.useMemo(() => {
    const choices: Array<{ value: number; label: string; disabled: boolean }> = [];
    const seen = new Set<number>();

    if (availableCount > 0 && availableCount < QUESTION_COUNT_PRESETS[0]) {
      choices.push({
        value: availableCount,
        label: `${availableCount} ${availableCount === 1 ? "question" : "questions"} (all available)`,
        disabled: false,
      });
      seen.add(availableCount);
    }

    for (const preset of QUESTION_COUNT_PRESETS) {
      if (seen.has(preset)) continue;
      seen.add(preset);
      const disabled = preset > availableCount;
      choices.push({
        value: preset,
        label: disabled
          ? `${preset} questions (requires ${preset}, ${availableCount} available)`
          : `${preset} questions`,
        disabled,
      });
    }

    if (
      availableCount > 0 &&
      activeCount > 0 &&
      activeCount <= availableCount &&
      !seen.has(activeCount)
    ) {
      choices.unshift({
        value: activeCount,
        label: `${activeCount} questions (all available)`,
        disabled: false,
      });
    }

    return choices;
  }, [availableCount, activeCount]);

  const offlineSelectedDiagramUnavailable =
    source === "atlas" &&
    mode === "identification" &&
    isOfflineMode &&
    identConfig.diagramId !== null &&
    !offlineDiagramIds.has(identConfig.diagramId);

  const insufficientPool =
    source === "atlas" && (availableCount === 0 || activeCount > availableCount);
  const canStartAtlas =
    !insufficientPool && !offlineSelectedDiagramUnavailable && activeCount > 0;

  const togglePdfSelection = (docId: string) => {
    const current = pdfConfig.documentIds;
    if (current.includes(docId)) {
      onChangePdfConfig({ documentIds: current.filter((id) => id !== docId) });
    } else if (current.length < 3) {
      onChangePdfConfig({ documentIds: [...current, docId] });
    }
  };

  const selectedPdfTopics = React.useMemo(() => {
    const set = new Set<string>(pdfBankStats?.topics ?? []);
    for (const doc of readyPdfDocuments) {
      if (pdfConfig.documentIds.includes(doc.id)) {
        for (const t of doc.topics) set.add(t);
      }
    }
    return Array.from(set).sort();
  }, [readyPdfDocuments, pdfConfig.documentIds, pdfBankStats]);

  const canStartPdf =
    Boolean(authUser) &&
    pdfConfig.documentIds.length > 0 &&
    !pdfStarting;

  return (
    <div className="ar-page ar-practice-hub">
      <header className="ar-practice-hub-header">
        <h1 className="ar-page-title">Practice &amp; mock exams</h1>
        <p className="ar-page-lead">Study smarter. Test what you know.</p>
      </header>

      {/* Two equal-width selectable mode cards (preserved approved layout) */}
      <section
        className="ar-mode-card-grid"
        role="radiogroup"
        aria-label="Practice mode"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === "identification"}
          className={`ar-mode-select-card ${mode === "identification" ? "is-selected" : ""}`}
          onClick={() => onModeChange("identification")}
          data-testid="mode-card-identification"
        >
          <div className="ar-mode-card-top">
            <span className="ar-module-icon" aria-hidden="true">
              <PracticeIcon size={20} />
            </span>
            <span
              className={`ar-mode-radio-dot ${mode === "identification" ? "is-selected" : ""}`}
              aria-hidden="true"
            >
              {mode === "identification" && <CheckCircleIcon size={18} />}
            </span>
          </div>
          <div className="ar-mode-card-body">
            <h2 className="ar-mode-card-title">Identification</h2>
            <p className="ar-mode-card-desc">
              {source === "pdf"
                ? "Identify structures, figures, and terms from your PDFs."
                : "Identify structures on the atlas."}
            </p>
          </div>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={mode === "exam"}
          className={`ar-mode-select-card ${mode === "exam" ? "is-selected" : ""}`}
          onClick={() => onModeChange("exam")}
          data-testid="mode-card-exam"
        >
          <div className="ar-mode-card-top">
            <span className="ar-module-icon" aria-hidden="true">
              <ClipboardCheckIcon size={20} />
            </span>
            <span
              className={`ar-mode-radio-dot ${mode === "exam" ? "is-selected" : ""}`}
              aria-hidden="true"
            >
              {mode === "exam" && <CheckCircleIcon size={18} />}
            </span>
          </div>
          <div className="ar-mode-card-body">
            <h2 className="ar-mode-card-title">Mock examination</h2>
            <p className="ar-mode-card-desc">
              {source === "pdf"
                ? "Take adaptive examinations from your uploaded PDF question banks."
                : "Answer anatomy-based questions."}
            </p>
          </div>
        </button>
      </section>

      {/* Full-width configuration panel */}
      <section
        className="ar-config-panel"
        aria-labelledby="practice-config-heading"
        data-testid="practice-config-panel"
      >
        <div className="ar-config-panel-head">
          <h2 id="practice-config-heading" className="ar-config-heading">
            {mode === "identification"
              ? "Customize your practice"
              : "Customize your examination"}
          </h2>
        </div>

        {/* Question Source Selector: Built-in Anatomy Atlas vs Uploaded Study Materials */}
        <div style={{ marginBottom: "18px" }}>
          <span className="ar-config-label" style={{ display: "block", marginBottom: "8px" }}>
            Question source
          </span>
          <div
            className="ar-source-selector-grid"
            role="radiogroup"
            aria-label="Question source"
          >
            <button
              type="button"
              role="radio"
              aria-checked={source === "atlas"}
              className={`ar-source-doc-option ${source === "atlas" ? "is-selected" : ""}`}
              onClick={() => onSourceChange("atlas")}
              data-testid="source-atlas-btn"
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
                <AtlasIcon size={16} />
                <span>Built-in Anatomy Atlas</span>
              </span>
              <span style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>
                Verified canine 2D &amp; 3D
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={source === "pdf"}
              className={`ar-source-doc-option ${source === "pdf" ? "is-selected" : ""}`}
              onClick={() => onSourceChange("pdf")}
              data-testid="source-pdf-btn"
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
                <StudyIcon size={16} />
                <span>Uploaded Study Materials</span>
              </span>
              <span style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>
                Up to 3 lecture PDFs
              </span>
            </button>
          </div>
        </div>

        {source === "atlas" ? (
          <>
            <div className="ar-config-grid">
              <label className="ar-config-field">
                <span className="ar-config-label">Anatomical system</span>
                <select
                  className="ar-config-select"
                  value={activeSystem}
                  onChange={(e) => handleSystemChange(e.target.value as SystemFilter)}
                  data-testid="config-system-select"
                >
                  {systemOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              </label>

              <label className="ar-config-field">
                <span className="ar-config-label">Region</span>
                <select
                  className="ar-config-select"
                  value={activeRegion}
                  onChange={(e) => handleRegionChange(e.target.value as RegionFilter)}
                  data-testid="config-region-select"
                >
                  {regionOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              </label>

              <label className="ar-config-field">
                <span className="ar-config-label">Number of questions</span>
                <select
                  className="ar-config-select"
                  value={String(activeCount)}
                  onChange={(e) => handleCountChange(Number(e.target.value))}
                  data-testid="config-count-select"
                  disabled={availableCount === 0}
                >
                  {availableCount === 0 ? (
                    <option value="0">No questions available</option>
                  ) : (
                    countChoices.map((choice) => (
                      <option
                        key={choice.value}
                        value={String(choice.value)}
                        disabled={choice.disabled}
                      >
                        {choice.label}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="ar-config-field">
                <span className="ar-config-label">Difficulty</span>
                <select
                  className="ar-config-select"
                  value={activeDifficulty}
                  onChange={(e) =>
                    handleDifficultyChange(e.target.value as DifficultyFilter)
                  }
                  data-testid="config-difficulty-select"
                >
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {mode === "identification" ? (
                <>
                  <label className="ar-config-field">
                    <span className="ar-config-label">Viewer mode</span>
                    <select
                      className="ar-config-select"
                      value={identConfig.visualMode}
                      onChange={(e) => {
                        const nextVisual = e.target.value as VisualModeFilter;
                        onChangeIdentConfig({
                          visualMode: nextVisual,
                          diagramId:
                            nextVisual === "3d" ? null : identConfig.diagramId,
                        });
                      }}
                      data-testid="config-visual-select"
                    >
                      {VISUAL_MODE_OPTIONS.map((opt) => (
                        <option
                          key={opt.id}
                          value={opt.id}
                          disabled={opt.id === "3d" && !has3DCatalog}
                        >
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="ar-config-field">
                    <span className="ar-config-label">Question format</span>
                    <select
                      className="ar-config-select"
                      value={identConfig.format}
                      onChange={(e) =>
                        onChangeIdentConfig({
                          format: e.target.value as IdentificationFormatFilter,
                        })
                      }
                      data-testid="config-format-select"
                    >
                      {IDENT_FORMAT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {identConfig.visualMode !== "3d" && (
                    <label className="ar-config-field">
                      <span className="ar-config-label">2D atlas plate (optional)</span>
                      <select
                        className="ar-config-select"
                        value={identConfig.diagramId ?? "all"}
                        onChange={(e) =>
                          onChangeIdentConfig({
                            diagramId:
                              e.target.value === "all" ? null : e.target.value,
                          })
                        }
                        data-testid="config-diagram-select"
                      >
                        <option value="all">All matching atlas plates</option>
                        {diagrams.map((d) => (
                          <option key={d.diagramId} value={d.diagramId}>
                            {d.shortTitle} ({d.markers.length} markers)
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              ) : (
                <>
                  <label className="ar-config-field">
                    <span className="ar-config-label">Visual questions</span>
                    <select
                      className="ar-config-select"
                      value={examConfig.visualMode}
                      onChange={(e) =>
                        onChangeExamConfig({
                          visualMode: e.target.value as VisualModeFilter,
                        })
                      }
                      data-testid="config-visual-select"
                    >
                      {VISUAL_MODE_OPTIONS.map((opt) => (
                        <option
                          key={opt.id}
                          value={opt.id}
                          disabled={opt.id === "3d" && !has3DCatalog}
                        >
                          {opt.examLabel}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="ar-config-field">
                    <span className="ar-config-label">
                      Examination timer (optional)
                    </span>
                    <select
                      className="ar-config-select"
                      value={
                        examConfig.timerMinutes === null
                          ? "none"
                          : String(examConfig.timerMinutes)
                      }
                      onChange={(e) =>
                        onChangeExamConfig({
                          timerMinutes:
                            e.target.value === "none"
                              ? null
                              : Number(e.target.value),
                        })
                      }
                      data-testid="config-timer-select"
                    >
                      {EXAM_TIMER_OPTIONS.map((opt) => (
                        <option
                          key={opt.label}
                          value={opt.value === null ? "none" : String(opt.value)}
                        >
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </div>

            {(insufficientPool || offlineSelectedDiagramUnavailable) && (
              <div
                className="ar-config-warning"
                role="alert"
                data-testid="config-validation-warning"
              >
                <AlertTriangleIcon size={16} />
                <span>
                  {offlineSelectedDiagramUnavailable
                    ? "This atlas diagram is not downloaded for offline use. Choose another diagram or select all matching plates."
                    : availableCount === 0
                      ? "No verified questions match the selected system, region, and difficulty combination. Broaden your region, system, or difficulty to continue."
                      : `Only ${availableCount} verified ${availableCount === 1 ? "question is" : "questions are"} available for this selection. Choose a lower question count or broaden your filters.`}
                </span>
              </div>
            )}

            <div className="ar-config-footer">
              <p
                className="ar-config-pool-meta ar-tabular"
                data-testid="config-pool-count"
              >
                {availableCount > 0
                  ? `${availableCount} verified ${availableCount === 1 ? "question" : "questions"} available for this selection`
                  : "0 verified questions available for this filter"}
              </p>

              <button
                type="button"
                className="ar-btn ar-btn-primary"
                disabled={!canStartAtlas}
                onClick={
                  mode === "identification"
                    ? onStartIdentification
                    : onStartExam
                }
                data-testid={
                  mode === "identification"
                    ? "start-practice-btn"
                    : "start-examination-btn"
                }
              >
                <span>
                  {mode === "identification"
                    ? "Start practice"
                    : "Start examination"}
                </span>
                <ArrowRightIcon size={16} />
              </button>
            </div>
          </>
        ) : !authChecked ? (
          <p className="ar-page-lead">Checking your study library...</p>
        ) : !authUser ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <p style={{ margin: 0, fontSize: "14px", color: "var(--color-text-secondary)" }}>
              Sign in to select up to 3 of your uploaded lecture PDFs and practice from your private persistent question banks.
            </p>
            <div>
              <Link href="/study" className="ar-btn ar-btn-primary">
                <span>Sign in &amp; open Study Materials</span>
                <ArrowRightIcon size={15} />
              </Link>
            </div>
          </div>
        ) : readyPdfDocuments.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <p style={{ margin: 0, fontSize: "14px", color: "var(--color-text-secondary)" }}>
              You have no processed lecture PDFs ready yet. Upload a PDF in Study Materials first.
            </p>
            <div>
              <Link href="/study" className="ar-btn ar-btn-primary">
                <span>Upload lecture PDFs</span>
                <ArrowRightIcon size={15} />
              </Link>
            </div>
          </div>
        ) : (
          /* Uploaded Study Materials Configuration */
          <>
            <div style={{ marginBottom: "16px" }}>
              <span className="ar-config-label" style={{ display: "block", marginBottom: "6px" }}>
                Selected documents ({pdfConfig.documentIds.length} of 3 max)
              </span>
              <div className="ar-source-doc-picker" data-testid="pdf-doc-picker">
                {readyPdfDocuments.map((doc) => {
                  const selected = pdfConfig.documentIds.includes(doc.id);
                  const disabled = !selected && pdfConfig.documentIds.length >= 3;
                  return (
                    <label
                      key={doc.id}
                      className={`ar-source-doc-option ${selected ? "is-selected" : ""}`}
                      style={{ opacity: disabled ? 0.55 : 1 }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={disabled}
                          onChange={() => togglePdfSelection(doc.id)}
                          style={{ accentColor: "var(--color-accent)" }}
                        />
                        <span>
                          <strong>{doc.title}</strong>{" "}
                          <span style={{ color: "var(--color-text-secondary)", fontSize: "12px" }}>
                            ({doc.subject} · {doc.pageCount}p)
                          </span>
                        </span>
                      </span>
                      <span className="ar-tabular" style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>
                        {doc.questionBankCount ?? 0} saved Qs
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="ar-config-grid">
              <label className="ar-config-field">
                <span className="ar-config-label">Examination mode</span>
                <select
                  className="ar-config-select"
                  value={pdfConfig.examMode}
                  onChange={(e) =>
                    onChangePdfConfig({ examMode: e.target.value as PdfExamMode })
                  }
                  data-testid="pdf-exam-mode-select"
                >
                  {PDF_EXAM_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ar-config-field">
                <span className="ar-config-label">Number of questions</span>
                <select
                  className="ar-config-select"
                  value={String(pdfConfig.questionCount)}
                  onChange={(e) =>
                    onChangePdfConfig({ questionCount: Number(e.target.value) })
                  }
                  data-testid="pdf-count-select"
                >
                  {[10, 20, 30, 50, 100].map((n) => {
                    const bankCount =
                      mode === "identification"
                        ? pdfBankStats?.totalIdentificationQuestions ?? 0
                        : pdfBankStats?.totalExamQuestions ?? 0;
                    const disable100 = n === 100 && bankCount < 90;
                    return (
                      <option key={n} value={String(n)} disabled={disable100}>
                        {disable100
                          ? `${n} questions (requires more saved bank questions)`
                          : `${n} questions`}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="ar-config-field">
                <span className="ar-config-label">Difficulty</span>
                <select
                  className="ar-config-select"
                  value={pdfConfig.difficulty}
                  onChange={(e) =>
                    onChangePdfConfig({
                      difficulty: e.target.value as DifficultyFilter,
                    })
                  }
                >
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {selectedPdfTopics.length > 0 && (
                <label className="ar-config-field">
                  <span className="ar-config-label">Topic or chapter (optional)</span>
                  <select
                    className="ar-config-select"
                    value={pdfConfig.topicFilter}
                    onChange={(e) =>
                      onChangePdfConfig({ topicFilter: e.target.value })
                    }
                  >
                    <option value="">All topics</option>
                    {selectedPdfTopics.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {mode === "exam" ? (
                <>
                  <label className="ar-config-field">
                    <span className="ar-config-label">Question format</span>
                    <select
                      className="ar-config-select"
                      value={pdfConfig.examFormat}
                      onChange={(e) =>
                        onChangePdfConfig({
                          examFormat: e.target
                            .value as PdfPracticeConfig["examFormat"],
                        })
                      }
                    >
                      <option value="multiple_choice">Multiple choice (baseline)</option>
                      <option value="mixed">Mixed validated formats</option>
                      <option value="true_false">True or false</option>
                    </select>
                  </label>

                  <label className="ar-config-field">
                    <span className="ar-config-label">Examination timer (optional)</span>
                    <select
                      className="ar-config-select"
                      value={
                        pdfConfig.timerMinutes === null
                          ? "none"
                          : String(pdfConfig.timerMinutes)
                      }
                      onChange={(e) =>
                        onChangePdfConfig({
                          timerMinutes:
                            e.target.value === "none"
                              ? null
                              : Number(e.target.value),
                        })
                      }
                    >
                      {EXAM_TIMER_OPTIONS.map((opt) => (
                        <option
                          key={opt.label}
                          value={opt.value === null ? "none" : String(opt.value)}
                        >
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <label className="ar-config-field">
                  <span className="ar-config-label">Identification type</span>
                  <select
                    className="ar-config-select"
                    value={pdfConfig.identModality}
                    onChange={(e) =>
                      onChangePdfConfig({
                        identModality: e.target
                          .value as PdfPracticeConfig["identModality"],
                      })
                    }
                  >
                    <option value="mixed">Visual figures &amp; text terminology</option>
                    <option value="visual">Visual PDF figures only (verified hotspots)</option>
                    <option value="text">Text-based terminology identification</option>
                  </select>
                </label>
              )}

              <label className="ar-config-field">
                <span className="ar-config-label">Start page (optional)</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  className="ar-input"
                  placeholder="All pages"
                  value={pdfConfig.pageRangeStart}
                  onChange={(e) =>
                    onChangePdfConfig({ pageRangeStart: e.target.value })
                  }
                />
              </label>

              <label className="ar-config-field">
                <span className="ar-config-label">End page (optional)</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  className="ar-input"
                  placeholder="All pages"
                  value={pdfConfig.pageRangeEnd}
                  onChange={(e) =>
                    onChangePdfConfig({ pageRangeEnd: e.target.value })
                  }
                />
              </label>
            </div>

            {pdfError && (
              <div className="ar-config-warning" role="alert" data-testid="pdf-practice-error">
                <AlertTriangleIcon size={16} />
                <span>{pdfError}</span>
              </div>
            )}

            <div className="ar-config-footer">
              <p className="ar-config-pool-meta ar-tabular" data-testid="pdf-bank-summary">
                {pdfBankStats
                  ? mode === "identification"
                    ? `${pdfBankStats.totalIdentificationQuestions} saved identification item(s) · Unlimited practice attempts`
                    : `${pdfBankStats.totalExamQuestions} saved exam question(s) (${pdfBankStats.unseenExamQuestions} unseen, ${pdfBankStats.incorrectExamQuestions} to review) · Unlimited attempts`
                  : "Select at least 1 processed PDF to begin"}
              </p>

              <button
                type="button"
                className="ar-btn ar-btn-primary"
                disabled={!canStartPdf}
                onClick={onStartPdfSession}
                data-testid="start-pdf-practice-btn"
              >
                <span>
                  {pdfStarting
                    ? "Preparing session..."
                    : mode === "identification"
                      ? "Start PDF identification"
                      : "Start PDF examination"}
                </span>
                <ArrowRightIcon size={16} />
              </button>
            </div>
          </>
        )}
      </section>

      {practiceHistory.length > 0 && (
        <details className="ar-details-accordion ar-practice-history-accordion">
          <summary>
            Recent practice &amp; exam history ({practiceHistory.length})
          </summary>
          <ul className="ar-history-list">
            {practiceHistory.slice(0, 8).map((item) => (
              <li key={item.sessionId} className="ar-history-item">
                <div>
                  <span className="ar-history-title">{item.diagramTitle}</span>
                  <span className="ar-history-meta">
                    {item.mode === "exam" ? "Mock examination" : "Identification"} ·{" "}
                    {new Date(item.completedAt).toLocaleDateString()}
                    {item.wasOffline ? " · Offline" : ""}
                  </span>
                </div>
                <span className="ar-history-score ar-tabular">
                  {item.score}/{item.total} (
                  {Math.round((item.score / Math.max(item.total, 1)) * 100)}%)
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
