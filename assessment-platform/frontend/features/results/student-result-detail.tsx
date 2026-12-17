'use client';
import Link from 'next/link';
import { useState } from 'react';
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
              <SavedAnswers attemptId={result.attemptId} questions={result.questions} />
            </section>
          </>
        )
      )}
    </main>
  );
}

function SavedAnswers({
  attemptId,
  questions,
}: {
  attemptId: string;
  questions: { attemptQuestionId: string; title: string }[];
}) {
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: ['attempt-history', attemptId],
    queryFn: ({ signal }) => attemptApi.history(attemptId, signal),
    enabled: open,
    retry: (count, error) =>
      !(error instanceof ApiError && [401, 403, 404].includes(error.status)) && count < 1,
  });
  return (
    <div className="saved-answer-review">
      <button className="result-link" aria-expanded={open} onClick={() => setOpen(!open)}>
        Review your saved answers
      </button>
      {open && (
        <div role="region" aria-label="Saved answers">
          {history.isPending ? (
            <p role="status">Loading saved answers...</p>
          ) : history.isError ? (
            <div role="alert">
              {history.error.message}{' '}
              <button onClick={() => void history.refetch()}>Retry saved answers</button>
            </div>
          ) : !history.data?.data.items.length ? (
            <p>No submitted answers are available yet.</p>
          ) : (
            history.data.data.items.map((answer) => (
              <details key={answer.id}>
                <summary>
                  {questions.find(
                    (question) => question.attemptQuestionId === answer.attemptQuestionId,
                  )?.title ?? 'Question'}{' '}
                  · {answer.language} · {answer.purpose.replaceAll('_', ' ')}
                </summary>
                <p>
                  Submitted {resultDate(answer.acceptedAt)} · {answer.status.replaceAll('_', ' ')}
                </p>
                <pre>
                  <code>{answer.sourceCode}</code>
                </pre>
              </details>
            ))
          )}
        </div>
      )}
    </div>
  );
}
