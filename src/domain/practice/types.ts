import type {
  Canine3DRegionId,
  Canine3DSide,
} from "@/domain/anatomy/canine3dTypes";
import type {
  AnatomyDiagram,
  AnatomyStructure,
  BodyRegionCategory,
  DiagramMarker,
  StructureType,
} from "@/domain/anatomy/types";

export type PracticeMode = "identification" | "exam";

export type VisualModeFilter = "both" | "2d" | "3d";

export type SystemFilter = "mixed" | StructureType;

export type RegionFilter = BodyRegionCategory;

export type DifficultyLevel = "easy" | "medium" | "hard";

export type DifficultyFilter = "mixed" | DifficultyLevel;

export type ExamQuestionCategory =
  | "structure_identification"
  | "terminology"
  | "location"
  | "function"
  | "classification"
  | "related_structures"
  | "diagram_identification"
  | "model_3d_identification"
  | "muscle_mechanics";

export interface ExamOption {
  id: string;
  text: string;
}

export interface ExamDiagramRef {
  diagramId: string;
  diagramTitle: string;
  viewingAngle: string;
  imageUrl: string;
  widthPx: number;
  heightPx: number;
  targetMarker: {
    x: number;
    y: number;
  };
}

export interface Exam3DRef {
  structureId: string;
  regionId: Canine3DRegionId;
  regionLabel: string;
  layer: StructureType;
  side: Canine3DSide | null;
}

export interface PdfQuestionSourceRef {
  documentId: string;
  documentTitle: string;
  pageNumbers: number[];
  excerpt: string;
  topic: string;
  questionType: string;
  figureId?: string | null;
  figureImageUrl?: string | null;
  figureCaption?: string | null;
}

export interface ExamQuestion {
  id: string;
  category: ExamQuestionCategory;
  categoryLabel: string;
  difficulty: DifficultyLevel;
  system: StructureType;
  regionCategory: Exclude<BodyRegionCategory, "all">;
  structureId: string;
  structureName: string;
  prompt: string;
  options: ExamOption[];
  correctOptionId: string;
  explanation: string;
  diagramRef?: ExamDiagramRef;
  model3dRef?: Exam3DRef;
  pdfSource?: PdfQuestionSourceRef;
  sourceLabel: string;
}

export interface ExamConfig {
  system: SystemFilter;
  region: RegionFilter;
  questionCount: number;
  difficulty: DifficultyFilter;
  visualMode: VisualModeFilter;
  /** Optional countdown timer in minutes; null disables the countdown timer (elapsed time is still tracked). */
  timerMinutes: number | null;
}

export type IdentificationQuestionKind =
  | "locate_on_diagram"
  | "identify_highlighted"
  | "name_multiple_choice";

export type IdentificationFormatFilter = "mixed" | IdentificationQuestionKind;

export interface IdentificationConfig {
  system: SystemFilter;
  region: RegionFilter;
  questionCount: number;
  difficulty: DifficultyFilter;
  visualMode: VisualModeFilter;
  format: IdentificationFormatFilter;
  /** Optional specific diagram lock (used when launching Practice from a specific Atlas plate). */
  diagramId: string | null;
}

export interface IdentificationQuestion {
  id: string;
  modality: "2d" | "3d";
  kind: IdentificationQuestionKind;
  difficulty: DifficultyLevel;
  system: StructureType;
  regionCategory: Exclude<BodyRegionCategory, "all">;
  diagram?: AnatomyDiagram;
  marker?: DiagramMarker;
  model3dRef?: Exam3DRef;
  structure: AnatomyStructure;
  prompt: string;
  /** Present for identify_highlighted and name_multiple_choice questions. */
  options?: ExamOption[];
  correctOptionId?: string;
  explanation: string;
}

export interface ExamSessionState {
  sessionId: string;
  config: ExamConfig;
  questions: ExamQuestion[];
  currentIndex: number;
  /** Map of questionId -> selected optionId */
  answers: Record<string, string>;
  /** Flagged question IDs */
  flaggedIds: string[];
  startedAtMs: number;
  submittedAtMs: number | null;
}

export interface ExamReviewItem {
  index: number;
  question: ExamQuestion;
  selectedOptionId: string | null;
  selectedText: string | null;
  correctOptionId: string;
  correctText: string;
  isCorrect: boolean;
  isUnanswered: boolean;
  wasFlagged: boolean;
}

export interface BreakdownBucket {
  key: string;
  label: string;
  correct: number;
  total: number;
  percentage: number;
}

export interface ExamEvaluationResult {
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  percentage: number;
  elapsedSeconds: number;
  bySystem: BreakdownBucket[];
  byRegion: BreakdownBucket[];
  byCategory: BreakdownBucket[];
  byTopic?: BreakdownBucket[];
  byDocument?: BreakdownBucket[];
  weakTopics?: string[];
  reviewItems: ExamReviewItem[];
  missedStructureIds: string[];
}

export interface QuestionValidationResult {
  valid: boolean;
  errors: string[];
}

export interface SystemOption {
  id: SystemFilter;
  label: string;
  count: number;
}

export interface PracticeRegionOption {
  id: RegionFilter;
  label: string;
  count: number;
}

export const QUESTION_COUNT_PRESETS = [10, 20, 30, 50, 100] as const;

export const DIFFICULTY_OPTIONS: Array<{ id: DifficultyFilter; label: string }> = [
  { id: "mixed", label: "Mixed difficulty" },
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Medium" },
  { id: "hard", label: "Hard" },
];

export const EXAM_TIMER_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: "No time limit" },
  { value: 15, label: "15 minutes" },
  { value: 30, label: "30 minutes" },
  { value: 45, label: "45 minutes" },
  { value: 60, label: "60 minutes" },
];

export const VISUAL_MODE_OPTIONS: Array<{
  id: VisualModeFilter;
  label: string;
  examLabel: string;
}> = [
  { id: "both", label: "2D atlas & 3D models", examLabel: "2D diagrams & 3D models" },
  { id: "2d", label: "2D atlas only", examLabel: "2D diagrams only" },
  { id: "3d", label: "3D models only", examLabel: "3D models only" },
];

export const EXAM_CATEGORY_LABELS: Record<ExamQuestionCategory, string> = {
  structure_identification: "Structure identification",
  terminology: "Anatomical terminology",
  location: "Anatomical location",
  function: "Structure function",
  classification: "Anatomical classification",
  related_structures: "Related structures",
  diagram_identification: "2D diagram identification",
  model_3d_identification: "3D model identification",
  muscle_mechanics: "Muscle origins, insertions & actions",
};

export const SYSTEM_LABELS: Record<StructureType, string> = {
  bone: "Skeletal system",
  muscle: "Muscular system",
  joint: "Joints and ligaments",
};
