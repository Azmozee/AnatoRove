"use client";

import React from "react";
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
import type { PracticeSessionRecord } from "@/features/offline/db";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ClipboardCheckIcon,
  PracticeIcon,
} from "@/features/atlas/components/BrandIcons";

interface PracticeSetupViewProps {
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

export function PracticeSetupView({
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

  // Build valid question-count options dynamically against the available pool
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

    // If current activeCount is custom (e.g. single-diagram count) and valid, ensure it's selectable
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
    mode === "identification" &&
    isOfflineMode &&
    identConfig.diagramId !== null &&
    !offlineDiagramIds.has(identConfig.diagramId);

  const insufficientPool = availableCount === 0 || activeCount > availableCount;
  const canStart =
    !insufficientPool && !offlineSelectedDiagramUnavailable && activeCount > 0;

  return (
    <div className="ar-page ar-practice-hub">
      <header className="ar-practice-hub-header">
        <h1 className="ar-page-title">Practice &amp; mock exams</h1>
        <p className="ar-page-lead">Study smarter. Test what you know.</p>
      </header>

      {/* Two equal-width selectable mode cards */}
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
              Identify structures on the atlas.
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
              Answer anatomy-based questions.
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
                      diagramId: nextVisual === "3d" ? null : identConfig.diagramId,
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
                        diagramId: e.target.value === "all" ? null : e.target.value,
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
                <span className="ar-config-label">Examination timer (optional)</span>
                <select
                  className="ar-config-select"
                  value={examConfig.timerMinutes === null ? "none" : String(examConfig.timerMinutes)}
                  onChange={(e) =>
                    onChangeExamConfig({
                      timerMinutes:
                        e.target.value === "none" ? null : Number(e.target.value),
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

        {/* Validation notice when pool is empty or insufficient */}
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
          <p className="ar-config-pool-meta ar-tabular" data-testid="config-pool-count">
            {availableCount > 0
              ? `${availableCount} verified ${availableCount === 1 ? "question" : "questions"} available for this selection`
              : "0 verified questions available for this filter"}
          </p>

          <button
            type="button"
            className="ar-btn ar-btn-primary"
            disabled={!canStart}
            onClick={
              mode === "identification" ? onStartIdentification : onStartExam
            }
            data-testid={
              mode === "identification"
                ? "start-practice-btn"
                : "start-examination-btn"
            }
          >
            <span>
              {mode === "identification" ? "Start practice" : "Start examination"}
            </span>
            <ArrowRightIcon size={16} />
          </button>
        </div>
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
