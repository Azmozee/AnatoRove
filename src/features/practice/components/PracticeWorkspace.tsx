"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
  type ExamQuestion,
  type ExamSessionState,
  type IdentificationConfig,
  type IdentificationQuestion,
  type PracticeMode,
} from "@/domain/practice/types";
import type {
  AuthUser,
  PdfExamMetadata,
  PdfExamMode,
  PdfIdentificationQuestionItem,
  StudyDocumentItem,
} from "@/domain/study/types";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import { PdfIdentificationSessionView } from "@/features/study/components/PdfIdentificationSessionView";
import { IdentificationSessionView } from "./IdentificationSessionView";
import { MockExamResultsView } from "./MockExamResultsView";
import { MockExamSessionView } from "./MockExamSessionView";
import {
  PracticeSetupView,
  resolvePdfFormats,
  type PdfBankSummaryStats,
  type PdfPracticeConfig,
  type PracticeSourceType,
} from "./PracticeSetupView";

type WorkspaceView =
  | "setup"
  | "identification"
  | "pdf_identification"
  | "exam"
  | "exam_results";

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
  const sourceParam = searchParams.get("source");
  const docParam = searchParams.get("doc");

  const validInitialDiagram =
    diagramParam && diagramsById.has(diagramParam) ? diagramParam : null;

  const [catalog3d, setCatalog3d] = useState<Canine3DCatalog | null>(null);
  const [view, setView] = useState<WorkspaceView>("setup");
  const [source, setSource] = useState<PracticeSourceType>(
    sourceParam === "pdf" && !validInitialDiagram ? "pdf" : "atlas"
  );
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

  // PDF Study Materials state
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [readyPdfDocuments, setReadyPdfDocuments] = useState<StudyDocumentItem[]>([]);
  const [pdfConfig, setPdfConfig] = useState<PdfPracticeConfig>(() => ({
    documentIds: docParam ? [docParam] : [],
    examMode: "mixed",
    questionCount: 10,
    difficulty: "mixed",
    topicFilter: "",
    pageRangeStart: "",
    pageRangeEnd: "",
    timerMinutes: null,
    examFormat: "multiple_choice",
    identModality: "mixed",
  }));
  const [pdfBankStats, setPdfBankStats] = useState<PdfBankSummaryStats | null>(null);
  const [pdfStarting, setPdfStarting] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Active sessions
  const [identQuestions, setIdentQuestions] = useState<IdentificationQuestion[]>([]);
  const [identSessionKey, setIdentSessionKey] = useState<number>(1);
  const [pdfIdentQuestions, setPdfIdentQuestions] = useState<PdfIdentificationQuestionItem[]>([]);
  const [pdfIdentNotice, setPdfIdentNotice] = useState<string | null>(null);
  const [activeExamSession, setActiveExamSession] = useState<ExamSessionState | null>(null);
  const [activePdfExamMeta, setActivePdfExamMeta] = useState<PdfExamMetadata | null>(null);
  const [examResult, setExamResult] = useState<ExamEvaluationResult | null>(null);

  // Load 3D catalog lazily
  useEffect(() => {
    let active = true;
    fetchPractice3DCatalog().then((cat) => {
      if (active && cat) setCatalog3d(cat);
    });
    return () => {
      active = false;
    };
  }, []);

  // Load auth & user's ready PDFs when needed
  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then(async (data: { user?: AuthUser | null }) => {
        if (!active) return;
        const u = data.user ?? null;
        setAuthUser(u);
        setAuthChecked(true);
        if (!u) return;
        const docsRes = await fetch("/api/study/documents", { cache: "no-store" });
        if (!active || !docsRes.ok) return;
        const docsData = (await docsRes.json()) as { documents?: StudyDocumentItem[] };
        const ready = (docsData.documents ?? []).filter((d) => d.status === "ready");
        setReadyPdfDocuments(ready);
        setPdfConfig((prev) => {
          const validIds = prev.documentIds.filter((id) =>
            ready.some((d) => d.id === id)
          );
          if (validIds.length > 0) return { ...prev, documentIds: validIds };
          return ready[0] ? { ...prev, documentIds: [ready[0].id] } : prev;
        });
      })
      .catch(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load saved question bank stats whenever selected PDFs change
  const refreshPdfBankStats = useCallback(async (docIds: string[]) => {
    if (docIds.length === 0) {
      setPdfBankStats(null);
      return;
    }
    try {
      const res = await fetch(
        `/api/study/question-bank?documentIds=${encodeURIComponent(docIds.join(","))}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const stats = (await res.json()) as PdfBankSummaryStats;
        setPdfBankStats(stats);
      }
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    if (authUser && source === "pdf") {
      void refreshPdfBankStats(pdfConfig.documentIds);
    }
  }, [authUser, source, pdfConfig.documentIds, refreshPdfBankStats]);

  // Dynamic system & region options derived directly from atlas dataset
  const systemOptions = useMemo(() => getDynamicSystemOptions(dataset), [dataset]);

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
      const next = chooseBestQuestionCount(prev.questionCount, identAvailableCount);
      return next === prev.questionCount ? prev : { ...prev, questionCount: next };
    });
  }, [identAvailableCount]);

  useEffect(() => {
    setExamConfig((prev) => {
      const next = chooseBestQuestionCount(prev.questionCount, examAvailableCount);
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
    setActivePdfExamMeta(null);
    setActiveExamSession(session);
    setExamResult(null);
    setView("exam");
  };

  const startPdfExamWithOverrides = useCallback(
    async (overrides?: { examMode?: PdfExamMode; topics?: string[] }) => {
      if (pdfConfig.documentIds.length === 0) return;
      setPdfError(null);
      setPdfStarting(true);
      try {
        const pStart = pdfConfig.pageRangeStart.trim()
          ? Number.parseInt(pdfConfig.pageRangeStart, 10)
          : null;
        const pEnd = pdfConfig.pageRangeEnd.trim()
          ? Number.parseInt(pdfConfig.pageRangeEnd, 10)
          : null;

        const topics =
          overrides?.topics ??
          (pdfConfig.topicFilter.trim() ? [pdfConfig.topicFilter.trim()] : undefined);

        const res = await fetch("/api/study/exams", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documentIds: pdfConfig.documentIds,
            examMode: overrides?.examMode ?? pdfConfig.examMode,
            questionCount: pdfConfig.questionCount,
            difficulty: pdfConfig.difficulty,
            topics,
            pageRangeStart: Number.isFinite(pStart) ? pStart : null,
            pageRangeEnd: Number.isFinite(pEnd) ? pEnd : null,
            allowedFormats: resolvePdfFormats(pdfConfig.examFormat),
            timerMinutes: pdfConfig.timerMinutes,
          }),
        });
        const data = (await res.json()) as {
          sessionId?: string;
          questions?: ExamQuestion[];
          config?: ExamConfig;
          metadata?: PdfExamMetadata;
          error?: string;
        };
        if (!res.ok || !data.sessionId || !data.questions || !data.config) {
          setPdfError(data.error ?? "Could not start PDF examination.");
          return;
        }
        const sessionState: ExamSessionState = {
          sessionId: data.sessionId,
          config: data.config,
          questions: data.questions,
          currentIndex: 0,
          answers: {},
          flaggedIds: [],
          startedAtMs: Date.now(),
          submittedAtMs: null,
        };
        setActivePdfExamMeta(data.metadata ?? null);
        setActiveExamSession(sessionState);
        setExamResult(null);
        setView("exam");
      } catch {
        setPdfError("Network error while creating PDF examination.");
      } finally {
        setPdfStarting(false);
      }
    },
    [pdfConfig]
  );

  const startPdfIdentification = useCallback(async () => {
    if (pdfConfig.documentIds.length === 0) return;
    setPdfError(null);
    setPdfStarting(true);
    try {
      const pStart = pdfConfig.pageRangeStart.trim()
        ? Number.parseInt(pdfConfig.pageRangeStart, 10)
        : null;
      const pEnd = pdfConfig.pageRangeEnd.trim()
        ? Number.parseInt(pdfConfig.pageRangeEnd, 10)
        : null;

      const res = await fetch("/api/study/identification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentIds: pdfConfig.documentIds,
          examMode: pdfConfig.examMode,
          questionCount: Math.min(50, pdfConfig.questionCount),
          difficulty: pdfConfig.difficulty,
          modality: pdfConfig.identModality,
          topics: pdfConfig.topicFilter.trim()
            ? [pdfConfig.topicFilter.trim()]
            : undefined,
          pageRangeStart: Number.isFinite(pStart) ? pStart : null,
          pageRangeEnd: Number.isFinite(pEnd) ? pEnd : null,
        }),
      });
      const data = (await res.json()) as {
        questions?: PdfIdentificationQuestionItem[];
        aiNotice?: string | null;
        error?: string;
      };
      if (!res.ok || !data.questions || data.questions.length === 0) {
        setPdfError(data.error ?? "No PDF identification items available.");
        return;
      }
      setPdfIdentQuestions(data.questions);
      setPdfIdentNotice(data.aiNotice ?? null);
      setIdentSessionKey((k) => k + 1);
      setView("pdf_identification");
    } catch {
      setPdfError("Network error while starting PDF identification.");
    } finally {
      setPdfStarting(false);
    }
  }, [pdfConfig]);

  const handleStartPdfSession = () => {
    if (mode === "identification") {
      void startPdfIdentification();
    } else {
      void startPdfExamWithOverrides();
    }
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

  const handlePdfSessionProgress = useCallback(
    (nextState: ExamSessionState) => {
      if (!activePdfExamMeta) return;
      fetch(`/api/study/exams/${nextState.sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers: nextState.answers,
          flaggedIds: nextState.flaggedIds,
        }),
      }).catch(() => {});
    },
    [activePdfExamMeta]
  );

  const handleSubmitExam = async (
    finalSession: ExamSessionState,
    submittedAtMs: number
  ) => {
    if (activePdfExamMeta) {
      const elapsedSeconds = Math.max(
        1,
        Math.round((submittedAtMs - finalSession.startedAtMs) / 1000)
      );
      try {
        const res = await fetch(
          `/api/study/exams/${finalSession.sessionId}/submit`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              answers: finalSession.answers,
              flaggedIds: finalSession.flaggedIds,
              elapsedSeconds,
            }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { result: ExamEvaluationResult };
          setActiveExamSession(finalSession);
          setExamResult(data.result);
          setView("exam_results");
          void refreshPdfBankStats(pdfConfig.documentIds);
          return;
        }
      } catch {
        // Fallback to local deterministic evaluation if offline
      }
    }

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

    if (!activePdfExamMeta) {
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
    }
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

  if (view === "pdf_identification" && pdfIdentQuestions.length > 0) {
    return (
      <PdfIdentificationSessionView
        key={identSessionKey}
        questions={pdfIdentQuestions}
        aiNotice={pdfIdentNotice}
        onRestart={() => void startPdfIdentification()}
        onExit={() => {
          setView("setup");
          void refreshPdfBankStats(pdfConfig.documentIds);
        }}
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
        onSessionProgress={activePdfExamMeta ? handlePdfSessionProgress : undefined}
        aiNotice={activePdfExamMeta?.aiNotice}
        onExitExam={() => {
          setActiveExamSession(null);
          setActivePdfExamMeta(null);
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
        pdfMetadata={activePdfExamMeta}
        onRetryExam={() => {
          if (activePdfExamMeta) {
            void startPdfExamWithOverrides();
          } else {
            handleStartExam();
          }
        }}
        onPracticeWeakTopics={
          activePdfExamMeta
            ? (weakTopics) => {
                void startPdfExamWithOverrides({
                  examMode: "weak_areas",
                  topics: weakTopics.slice(0, 4),
                });
              }
            : undefined
        }
        onGenerateAnotherExam={
          activePdfExamMeta
            ? () => {
                void startPdfExamWithOverrides({ examMode: "mixed" });
              }
            : undefined
        }
        onReturnToPractice={() => {
          setView("setup");
          setMode("exam");
          setActivePdfExamMeta(null);
        }}
      />
    );
  }

  return (
    <PracticeSetupView
      source={source}
      onSourceChange={(next) => {
        setSource(next);
        setPdfError(null);
      }}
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
      authUser={authUser}
      authChecked={authChecked}
      readyPdfDocuments={readyPdfDocuments}
      pdfConfig={pdfConfig}
      onChangePdfConfig={(patch) =>
        setPdfConfig((prev) => ({ ...prev, ...patch }))
      }
      pdfBankStats={pdfBankStats}
      pdfStarting={pdfStarting}
      pdfError={pdfError}
      onStartPdfSession={handleStartPdfSession}
    />
  );
}
