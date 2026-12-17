'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { attemptApi } from '@/services/attempt-api';
import { ApiError } from '@/services/api-client';
import { PlatformLogo } from '@/components/platform-logo';
import { resultDate, resultStatus } from './previous-results';

export function StudentResultDetail({ attemptId }: { attemptId: string }) {
  const query = useQuery({
    queryKey: ['result', attemptId],
    queryFn: ({ signal }) => attemptApi.result(attemptId, signal),
    refetchInterval: (query) => {
      const result = query.state.data?.data;
      return result && (result.status !== 'COMPLETE' || !result.feedbackReleased) ? 15000 : false;
    },
    retry: (count, error) =>
      !(error instanceof ApiError && [401, 403, 404].includes(error.status)) && count < 1,
  });
  const result = query.data?.data;
  return (
    <main className="student-result-page">
      <header className="student-result-header">
        <PlatformLogo />
        <Link className="result-link" href="/dashboard#previous-results">
          Back to dashboard
        </Link>
      </header>
      {query.isPending ? (
        <p role="status">Loading your result...</p>
      ) : query.isError ? (
        <div className="dashboard-alert" role="alert">
          <h1>Unable to load this result</h1>
          <p>{query.error.message}</p>
          <button onClick={() => void query.refetch()}>Retry</button>
        </div>
      ) : (
        result && (
          <>
            <section className="student-result-summary">
              <span className="eyebrow">ASSESSMENT RESULT</span>
              <h1>{result.assessmentTitle}</h1>
              <p>{resultStatus(result)}</p>
              <h2>
                {result.feedbackReleased && result.totalScore !== null
                  ? `${result.totalScore} / ${result.maximumScore} marks`
                  : result.feedbackReleased
                    ? 'Result pending'
                    : 'Marks not released'}
              </h2>
              {!result.feedbackReleased && (
                <p>
                  {result.resultsReleaseAt
                    ? `Marks will be available after ${resultDate(result.resultsReleaseAt)}.`
                    : 'Your coordinator has not released the marks yet.'}
                </p>
              )}
              {result.status === 'REQUIRES_REVIEW' && (
                <p>
                  Your result is being reviewed. Marks will appear after the review and result
                  release.
                </p>
              )}
              {result.computedAt && (
                <p className="result-note">Evaluated {resultDate(result.computedAt)}</p>
              )}
              <button
                className="refresh-button"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                Refresh result
              </button>
            </section>
            <section className="previous-results" aria-label="Question results">
              <h2>Marks by question</h2>
              <div className="student-question-results">
                {result.questions.map((question, index) => (
                  <article key={question.attemptQuestionId}>
                    <div>
                      <span className="eyebrow">
                        QUESTION {index + 1} · {question.difficulty}
                      </span>
                      <h3>{question.title}</h3>
                    </div>
                    <div>
                      <strong>
                        {result.feedbackReleased && question.score !== null
                          ? `${question.score} / ${question.maximumScore}`
                          : 'Marks pending'}
                      </strong>
                      <p>
                        {result.feedbackReleased
                          ? (question.verdict?.replaceAll('_', ' ') ?? 'Not evaluated')
                          : 'Awaiting result release'}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
              <Link className="result-link" href={`/attempts/${result.attemptId}`}>
                Review your saved answers
              </Link>
            </section>
          </>
        )
      )}
    </main>
  );
}
