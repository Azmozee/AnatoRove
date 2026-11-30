"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Canine3DCatalog } from "@/domain/anatomy/canine3dTypes";
import {
  createExamSession,
  evaluateExamSession,
} from "@/domain/practice/examSession";
import {
  countIdentificationPool,
  generateIdentificationSession,
} from "@/domain/practice/identificationGenerator";
import {
  buildAllVerifiedExamQuestions,
  filterExamQuestions,
  generateMockExamQuestions,
  getDynamicRegionOptions,
  getDynamicSystemOptions,
} from "@/domain/practice/questionGenerator";
import {
  QUESTION_COUNT_PRESETS,
  SYSTEM_LABELS,
  type ExamConfig,
  type ExamEvaluationResult,
  type ExamSessionState,
  type IdentificationConfig,
  type IdentificationQuestion,
  type PracticeMode,
} from "@/domain/practice/types";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import { IdentificationSessionView } from "./IdentificationSessionView";
import { MockExamResultsView } from "./MockExamResultsView";
import { MockExamSessionView } from "./MockExamSessionView";
import { PracticeSetupView } from "./PracticeSetupView";

type WorkspaceView = "setup" | "identification" | "exam" | "exam_results";

let cachedPractice3DCatalogPromise: Promise<Canine3DCatalog | null> | null = null;

function fetchPractice3DCatalog(): Promise<Canine3DCatalog | null> {
  if (!cachedPractice3DCatalogPromise) {
    cachedPractice3DCatalogPromise = fetch("/api/models/canine")
      .then((res) => (res.ok ? (res.json() as Promise<Canine3DCatalog>) : null))
      .catch(() => null);
  }
  return cachedPractice3DCatalogPromise;
}

function chooseBestQuestionCount(current: number, available: number): number {
  if (available <= 0) return 0;
  if (current > 0 && current <= available) return current;
  let best = Math.min(available, QUESTION_COUNT_PRESETS[0]);
  for (const preset of QUESTION_COUNT_PRESETS) {
    if (preset <= available && preset <= 20) {
      best = preset;
    }
  }
  return best;
}

export function PracticeWorkspace() {
  const searchParams = useSearchParams();
  const {
    dataset,
    isOfflineMode,
    offlineDiagramIds,
    practiceHistory,
    recordPracticeSession,
  } = useOfflineAtlas();

  const structuresById = useMemo(
    () => new Map(dataset.structures.map((s) => [s.id, s])),
    [dataset.structures]
  );

  const diagramsById = useMemo(
    () => new Map(dataset.diagrams.map((d) => [d.diagramId, d])),
    [dataset.diagrams]
  );

  const diagramParam = searchParams.get("diagram");
  const modeParam = searchParams.get("mode");
  const validInitialDiagram =
    diagramParam && diagramsById.has(diagramParam) ? diagramParam : null;

  const [catalog3d, setCatalog3d] = useState<Canine3DCatalog | null>(null);
  const [view, setView] = useState<WorkspaceView>("setup");
  const [mode, setMode] = useState<PracticeMode>(
    modeParam === "exam" && !validInitialDiagram ? "exam" : "identification"
  );

  const [identConfig, setIdentConfig] = useState<IdentificationConfig>(() => ({
    system: "mixed",
    region: "all",
    questionCount: 10,
    difficulty: "mixed",
    visualMode: validInitialDiagram ? "2d" : "both",
    format: validInitialDiagram ? "locate_on_diagram" : "mixed",
    diagramId: validInitialDiagram,
  }));

  const [examConfig, setExamConfig] = useState<ExamConfig>({
    system: "mixed",
    region: "all",
    questionCount: 20,
    difficulty: "mixed",
    visualMode: "both",
    timerMinutes: null,
  });

  // Load tiny 3D metadata catalog lazily so 3D questions are available without downloading any GLBs until started
  useEffect(() => {
    let active = true;
    fetchPractice3DCatalog().then((cat) => {
      if (active && cat) {
        setCatalog3d(cat);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Active sessions
  const [identQuestions, setIdentQuestions] = useState<IdentificationQuestion[]>(
    []
  );
  const [identSessionKey, setIdentSessionKey] = useState<number>(1);
  const [activeExamSession, setActiveExamSession] =
    useState<ExamSessionState | null>(null);
  const [examResult, setExamResult] = useState<ExamEvaluationResult | null>(
    null
  );

  // Dynamic system & region options derived directly from dataset
  const systemOptions = useMemo(
    () => getDynamicSystemOptions(dataset),
    [dataset]
  );

  const activeSystem =
    mode === "identification" ? identConfig.system : examConfig.system;

  const regionOptions = useMemo(
    () => getDynamicRegionOptions(dataset, activeSystem),
    [dataset, activeSystem]
  );

  useEffect(() => {
    const validRegions = new Set(regionOptions.map((r) => r.id));
    if (mode === "identification" && !validRegions.has(identConfig.region)) {
      setIdentConfig((prev) => ({ ...prev, region: "all" }));
    }
    if (mode === "exam" && !validRegions.has(examConfig.region)) {
      setExamConfig((prev) => ({ ...prev, region: "all" }));
    }
  }, [regionOptions, mode, identConfig.region, examConfig.region]);

  // Precompute verified exam question pool (2D + 3D + text)
  const allVerifiedExamQuestions = useMemo(
    () => buildAllVerifiedExamQuestions(dataset, 2026, catalog3d),
    [dataset, catalog3d]
  );

  const identAvailableCount = useMemo(
    () => countIdentificationPool(dataset, identConfig, catalog3d),
    [dataset, identConfig, catalog3d]
  );

  const examAvailableCount = useMemo(
    () => filterExamQuestions(allVerifiedExamQuestions, examConfig).length,
    [allVerifiedExamQuestions, examConfig]
  );

  useEffect(() => {
    setIdentConfig((prev) => {
      const next = chooseBestQuestionCount(
        prev.questionCount,
        identAvailableCount
      );
      return next === prev.questionCount ? prev : { ...prev, questionCount: next };
    });
  }, [identAvailableCount]);

  useEffect(() => {
    setExamConfig((prev) => {
      const next = chooseBestQuestionCount(
        prev.questionCount,
        examAvailableCount
      );
      return next === prev.questionCount ? prev : { ...prev, questionCount: next };
    });
  }, [examAvailableCount]);

  const handleStartIdentification = () => {
    const { questions } = generateIdentificationSession(
      dataset,
      identConfig,
      Date.now(),
      catalog3d
    );
    if (questions.length === 0) return;
    setIdentQuestions(questions);
    setIdentSessionKey((k) => k + 1);
    setView("identification");
  };

  const handleStartExam = () => {
    const { questions } = generateMockExamQuestions(
      dataset,
      examConfig,
      Date.now(),
      catalog3d
    );
    if (questions.length === 0) return;
    const session = createExamSession(examConfig, questions, Date.now());
    setActiveExamSession(session);
    setExamResult(null);
    setView("exam");
  };

  const handleCompleteIdentification = (summary: {
    score: number;
    total: number;
    missedStructureIds: string[];
    title: string;
    diagramId: string;
  }) => {
    recordPracticeSession({
      mode: "identification",
      diagramId: summary.diagramId,
      diagramTitle: summary.title,
      score: summary.score,
      total: summary.total,
      missedStructureIds: summary.missedStructureIds,
      systemFilter: identConfig.system,
      regionFilter: identConfig.region,
      difficulty: identConfig.difficulty,
    }).catch(() => {});
  };

  const handleSubmitExam = (
    finalSession: ExamSessionState,
    submittedAtMs: number
  ) => {
    const evaluated = evaluateExamSession(
      finalSession.questions,
      finalSession.answers,
      finalSession.flaggedIds,
      finalSession.startedAtMs,
      submittedAtMs
    );
    setActiveExamSession(finalSession);
    setExamResult(evaluated);
    setView("exam_results");

    const systemTitle =
      finalSession.config.system === "mixed"
        ? "Mixed canine anatomy"
        : SYSTEM_LABELS[finalSession.config.system];

    recordPracticeSession({
      mode: "exam",
      diagramId: `mock-exam-${finalSession.config.system}`,
      diagramTitle: `${systemTitle} (${evaluated.totalQuestions}Q)`,
      score: evaluated.correctCount,
      total: evaluated.totalQuestions,
      missedStructureIds: evaluated.missedStructureIds,
      elapsedSeconds: evaluated.elapsedSeconds,
      systemFilter: finalSession.config.system,
      regionFilter: finalSession.config.region,
      difficulty: finalSession.config.difficulty,
    }).catch(() => {});
  };

  if (view === "identification" && identQuestions.length > 0) {
    return (
      <IdentificationSessionView
        key={identSessionKey}
        questions={identQuestions}
        structuresById={structuresById}
        catalog3d={catalog3d}
        isOfflineMode={isOfflineMode}
        offlineDiagramIds={offlineDiagramIds}
        onComplete={handleCompleteIdentification}
        onRetryMissed={(missed) => {
          setIdentQuestions(missed);
          setIdentSessionKey((k) => k + 1);
        }}
        onRestart={handleStartIdentification}
        onExit={() => setView("setup")}
      />
    );
  }

  if (view === "exam" && activeExamSession) {
    return (
      <MockExamSessionView
        key={activeExamSession.sessionId}
        initialSession={activeExamSession}
        catalog3d={catalog3d}
        structuresById={structuresById}
        onSubmitExam={handleSubmitExam}
        onExitExam={() => {
          setActiveExamSession(null);
          setView("setup");
        }}
      />
    );
  }

  if (view === "exam_results" && activeExamSession && examResult) {
    return (
      <MockExamResultsView
        config={activeExamSession.config}
        result={examResult}
        catalog3d={catalog3d}
        structuresById={structuresById}
        onRetryExam={handleStartExam}
        onReturnToPractice={() => {
          setView("setup");
          setMode("exam");
        }}
      />
    );
  }

  return (
    <PracticeSetupView
      mode={mode}
      onModeChange={setMode}
      systemOptions={systemOptions}
      regionOptions={regionOptions}
      diagrams={dataset.diagrams}
      identConfig={identConfig}
      examConfig={examConfig}
      onChangeIdentConfig={(patch) =>
        setIdentConfig((prev) => ({ ...prev, ...patch }))
      }
      onChangeExamConfig={(patch) =>
        setExamConfig((prev) => ({ ...prev, ...patch }))
      }
      availableCount={
        mode === "identification" ? identAvailableCount : examAvailableCount
      }
      has3DCatalog={Boolean(catalog3d) && !isOfflineMode}
      isOfflineMode={isOfflineMode}
      offlineDiagramIds={offlineDiagramIds}
      onStartIdentification={handleStartIdentification}
      onStartExam={handleStartExam}
      practiceHistory={practiceHistory}
    />
  );
}
