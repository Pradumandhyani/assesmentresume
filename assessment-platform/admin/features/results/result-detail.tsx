'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useAdminQuery } from '@/hooks/use-admin';
import { queryString } from '@/services/api-client';
import type { Page } from '@/types/admin';
import {
  Badge,
  dateTime,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeading,
  Pagination,
} from '@/components/ui/management';
import type { AdminResult, AdminSubmission } from './result-types';

interface Analysis extends AdminResult {
  gradingPolicyVersion: string;
  startedAt: string;
  finalizedAt: string | null;
  finalizationReason: string | null;
}
export function ResultDetail({ attemptId }: { attemptId: string }) {
  const query = useAdminQuery<Analysis>(`/admin/results/${encodeURIComponent(attemptId)}`);
  const [page, setPage] = useState(1);
  const [codeId, setCodeId] = useState<string | null>(null);
  const [codeLocation, setCodeLocation] = useState<'grade' | 'history'>('history');
  const submissions = useAdminQuery<Page<AdminSubmission>>(
    `/admin/submissions${queryString({ attemptId, page, pageSize: 20 })}`,
    10000,
  );
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const result = query.data.data;
  const selected = new Set(
    result.questions.flatMap((q) => (q.submissionId ? [q.submissionId] : [])),
  );
  return (
    <>
      <PageHeading
        eyebrow="STUDENT RESULT ANALYSIS"
        title={result.studentName}
        description={`${result.externalId} · ${result.assessmentTitle}`}
        action={
          <Link className="button secondary" href="/results">
            All results
          </Link>
        }
      />
      <section className="panel form-panel" aria-label="Result summary">
        <div className="panel-heading">
          <h2>
            {result.totalScore ?? 'Requires review'} / {result.maximumScore} marks
          </h2>
          <Badge>{result.status}</Badge>
        </div>
        <p>
          {result.institution?.name ?? 'Unassigned institution'} · {result.course ?? 'No course'} ·{' '}
          {result.cohort ?? 'No batch'}
        </p>
        <p className="muted">
          Started {dateTime(result.startedAt)} · Finalized{' '}
          {result.finalizedAt ? dateTime(result.finalizedAt) : 'Pending'}
        </p>
        <p className="muted">
          Marks below come from the submission selected by the assessment&apos;s grading policy.
          Public runs do not contribute to the final score.
        </p>
      </section>
      <section className="panel form-panel" aria-label="Question marks">
        <h2>Marks by question</h2>
        <div className="result-analysis-questions">
          {result.questions.map((q, index) => (
            <div key={q.attemptQuestionId}>
              <h3>
                {index + 1}. {q.title}
              </h3>
              <div>
                <Badge>{q.difficulty}</Badge>
                <strong>
                  {q.score ?? 'Pending'} / {q.maximumScore} marks
                </strong>
                <Badge>{q.verdict ?? 'NOT_EVALUATED'}</Badge>
              </div>
              <p className="muted">{q.topics.join(', ')}</p>
              {q.submissionId && (
                <button
                  className="text-button"
                  aria-expanded={codeLocation === 'grade' && codeId === q.submissionId}
                  onClick={() => {
                    setCodeLocation('grade');
                    setCodeId(
                      codeLocation === 'grade' && codeId === q.submissionId ? null : q.submissionId,
                    );
                  }}
                >
                  View graded code
                </button>
              )}
              {codeLocation === 'grade' && codeId === q.submissionId && q.submissionId && (
                <SubmissionCode id={q.submissionId} />
              )}
            </div>
          ))}
        </div>
      </section>
      <section className="panel" aria-label="Submission history">
        <div className="table-toolbar">
          <h2>Every run and submission</h2>
        </div>
        {submissions.isPending ? (
          <LoadingState />
        ) : submissions.isError ? (
          <ErrorState error={submissions.error} retry={() => void submissions.refetch()} />
        ) : !submissions.data.data.items.length ? (
          <EmptyState
            title="No submissions"
            description="No runs or submissions were recorded for this attempt."
          />
        ) : (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Type / language</th>
                    <th>Evaluation</th>
                    <th>Cases passed</th>
                    <th>Marks</th>
                    <th>Submitted</th>
                    <th>Code</th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.data.data.items.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.questionTitle}</strong>
                        {selected.has(s.id) && <small>Used for final grade</small>}
                      </td>
                      <td>
                        {s.purpose === 'RUN_PUBLIC'
                          ? 'Public run'
                          : s.purpose === 'FINAL'
                            ? 'Final snapshot'
                            : 'Solution submission'}
                        <small>{s.language}</small>
                      </td>
                      <td>
                        <Badge>{s.result?.verdict ?? s.status}</Badge>
                        {s.errorCode && <small>{s.errorCode}</small>}
                      </td>
                      <td>
                        {s.result ? `${s.result.passedCount} / ${s.result.totalCount}` : 'Pending'}
                      </td>
                      <td>
                        {s.purpose === 'RUN_PUBLIC'
                          ? 'Practice only'
                          : (s.result?.score ?? 'Pending')}
                      </td>
                      <td>{dateTime(s.acceptedAt)}</td>
                      <td>
                        <button
                          className="text-button"
                          aria-expanded={codeLocation === 'history' && codeId === s.id}
                          onClick={() => {
                            setCodeLocation('history');
                            setCodeId(codeLocation === 'history' && codeId === s.id ? null : s.id);
                          }}
                        >
                          View code
                        </button>
                        {codeLocation === 'history' && codeId === s.id && (
                          <SubmissionCode id={s.id} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageSize={20}
              total={submissions.data.data.total}
              onChange={(p) => {
                setPage(p);
                setCodeId(null);
              }}
            />
          </>
        )}
      </section>
    </>
  );
}
function SubmissionCode({ id }: { id: string }) {
  const query = useAdminQuery<{
    sourceCode: string;
    language: string;
    result: AdminSubmission['result'];
  }>(`/admin/submissions/${encodeURIComponent(id)}`);
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return (
    <div className="submission-code" role="region" aria-label="Submitted code">
      <strong>{query.data.data.language}</strong>
      {query.data.data.result && (
        <p>
          CPU: {query.data.data.result.cpuTimeMs ?? 'Unavailable'} ms · Memory:{' '}
          {query.data.data.result.memoryKiB ?? 'Unavailable'} KiB
        </p>
      )}
      <pre>
        <code>{query.data.data.sourceCode}</code>
      </pre>
    </div>
  );
}
