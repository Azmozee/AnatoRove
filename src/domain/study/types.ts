export const VETERINARY_SUBJECTS = [
  "Canine Anatomy",
  "Veterinary Physiology",
  "Histology",
  "Animal Nutrition",
  "Pathology",
  "Pharmacology",
  "Microbiology & Immunology",
  "Parasitology",
  "Clinical & Diagnostics",
  "General Veterinary",
  "Other",
] as const;

export type VeterinarySubject = (typeof VETERINARY_SUBJECTS)[number] | string;

export type StudyDocumentStatus = "uploading" | "processing" | "ready" | "failed";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: "student" | "admin";
  storageQuotaBytes: number;
  aiDisclosureAcceptedAt: string | null;
  createdAt: string;
}

export interface StudySetItem {
  id: string;
  title: string;
  subject: string;
  description: string;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentTocEntry {
  title: string;
  pageNumber: number;
  level: number;
}

export interface StudyDocumentItem {
  id: string;
  studySetId: string | null;
  title: string;
  originalFilename: string;
  subject: string;
  fileSizeBytes: number;
  derivedBytes: number;
  pageCount: number;
  status: StudyDocumentStatus;
  processingStage: string;
  processingProgress: number;
  errorMessage: string | null;
  hasTextLayer: boolean;
  ocrPagesCount: number;
  toc: DocumentTocEntry[];
  topics: string[];
  questionBankCount?: number;
  figureCount?: number;
  verifiedFigureCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DailyQuotaStatus {
  timezone: string;
  quotaDate: string;
  nextResetIso: string;
  uploadsUsedToday: number;
  maxDailyUploads: number;
  uploadsRemainingToday: number;
  uploadedBytesToday: number;
  maxDailyUploadBytes: number;
  maxPdfSizeBytes: number;
  maxPdfPages: number;
  maxStudySetPdfs: number;
  storageUsedBytes: number;
  storageQuotaBytes: number;
  activeAiJobs: number;
  maxActiveAiJobs: number;
}

export type SummaryMode = "quick" | "detailed" | "exam_reviewer" | "key_terms";

export type SummaryCoverageScope =
  | "full_document"
  | "selected_chapters"
  | "page_range"
  | "multi_document";

export interface SourceCitation {
  documentId: string;
  filename: string;
  pageNumber: number;
  sectionTitle?: string;
  excerpt?: string;
  figureId?: string | null;
}

export interface SummarySection {
  heading: string;
  summary: string;
  bulletPoints: string[];
  citations: SourceCitation[];
}

export interface SummaryKeyTerm {
  term: string;
  definition: string;
  category?: string;
  citations: SourceCitation[];
}

export interface SummaryTable {
  title: string;
  headers: string[];
  rows: string[][];
  citations: SourceCitation[];
}

export interface StructuredSummaryContent {
  overview: string;
  sections: SummarySection[];
  keyTerms: SummaryKeyTerm[];
  tables: SummaryTable[];
  reviewPoints: string[];
  contradictions: string[];
  limitationsNote: string | null;
}

export interface SavedSummaryRecord {
  id: string;
  scopeKey: string;
  documentIds: string[];
  studySetId: string | null;
  mode: SummaryMode;
  coverageScope: SummaryCoverageScope;
  chapterFilter: string | null;
  pageRangeStart: number | null;
  pageRangeEnd: number | null;
  title: string;
  subjectDetected: string;
  content: StructuredSummaryContent;
  citations: SourceCitation[];
  limitationsNote: string | null;
  modelUsed: string;
  createdAt: string;
  updatedAt: string;
}

export type PdfExamMode =
  | "mixed"
  | "new_questions"
  | "weak_areas"
  | "review_mistakes"
  | "custom";

export type StudyQuestionType =
  | "multiple_choice"
  | "true_false"
  | "short_answer"
  | "fill_in_blank"
  | "definition_identification"
  | "terminology_identification"
  | "diagram_identification"
  | "conceptual"
  | "application";

export interface SourceFigureItem {
  id: string;
  documentId: string;
  pageNumber: number;
  figureIndex: number;
  label: string;
  caption: string;
  nearbyText: string;
  mimeType: string;
  widthPx: number;
  heightPx: number;
  extractionKind: "embedded_image" | "page_region";
  suitableForIdentification: boolean;
  verificationStatus: "unverified" | "verified" | "excluded";
  imageUrl: string;
  annotations: FigureAnnotationItem[];
}

export interface HideBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FigureAnnotationItem {
  id: string;
  figureId: string;
  documentId: string;
  labelText: string;
  acceptedSynonyms: string[];
  normX: number;
  normY: number;
  normWidth: number;
  normHeight: number;
  hideBox: HideBoxRect | null;
  sourceExcerpt: string;
  explanation: string;
  verified: boolean;
  verifiedBy: "manual" | "verified_caption";
}

export interface PdfIdentificationQuestionItem {
  id: string;
  documentId: string;
  documentTitle: string;
  questionType: StudyQuestionType;
  isVisual: boolean;
  prompt: string;
  options: Array<{ id: string; text: string }>;
  difficulty: "easy" | "medium" | "hard";
  topic: string;
  sourcePages: number[];
  sourceExcerpt: string;
  figure?: {
    id: string;
    imageUrl: string;
    widthPx: number;
    heightPx: number;
    caption: string;
    pageNumber: number;
    annotation?: {
      id: string;
      normX: number;
      normY: number;
      normWidth: number;
      normHeight: number;
      hideBox: HideBoxRect | null;
    };
    allHotspots?: Array<{
      id: string;
      normX: number;
      normY: number;
      normWidth: number;
      normHeight: number;
      hideBox: HideBoxRect | null;
    }>;
  };
}

export interface PdfExamMetadata {
  sessionId: string;
  examMode: PdfExamMode;
  documentIds: string[];
  documentTitles: Record<string, string>;
  savedQuestionsUsed: number;
  newlyGeneratedCount: number;
  aiNotice: string | null;
  bankExhausted: boolean;
}
