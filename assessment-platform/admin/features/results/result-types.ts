export interface AdminResult {
  id: string;
  attemptId: string;
  assessmentId: string;
  assessmentTitle: string;
  studentId: string;
  studentName: string;
  externalId: string;
  institution: { id: string; institutionId: string; name: string } | null;
  course: string | null;
  cohort: string | null;
  status: string;
  totalScore: string | null;
  maximumScore: string;
  computedAt: string | null;
  questions: {
    attemptQuestionId: string;
    finalSubmissionId: string | null;
    title: string;
    difficulty: string;
    topics: string[];
    score: string | null;
    maximumScore: string;
    verdict: string | null;
    submissionId: string | null;
  }[];
}
export interface AdminSubmission {
  id: string;
  attemptQuestionId: string;
  questionTitle: string;
  purpose: string;
  language: string;
  status: string;
  acceptedAt: string;
  completedAt: string | null;
  errorCode: string | null;
  result: {
    verdict: string;
    passedCount: number;
    totalCount: number;
    score: string;
    cpuTimeMs: number | null;
    memoryKiB: number | null;
  } | null;
}
