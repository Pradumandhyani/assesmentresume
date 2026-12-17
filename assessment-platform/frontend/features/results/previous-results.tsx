'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ApiError, apiRequest, type ApiSuccess } from '@/services/api-client';
import type { components } from '@/types/api';

type Summary = components['schemas']['StudentResultSummary'];
export const resultDate = (value: string) => new Date(value).toLocaleString();
export function resultStatus(
  result: Pick<Summary, 'attemptStatus' | 'status' | 'feedbackReleased'>,
) {
  if (result.attemptStatus === 'VOIDED') return 'Voided';
  if (result.status === 'PENDING') return 'Grading in progress';
  if (result.status === 'REQUIRES_REVIEW') return 'Under review';
  return result.feedbackReleased ? 'Result released' : 'Awaiting release';
}
export function PreviousResults() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['previous-results', page],
    queryFn: ({ signal }) =>
      apiRequest<ApiSuccess<'getStudentResults'>>(
        `/api/v1/student/results?page=${page}&pageSize=10`,
        { signal },
      ),
    refetchInterval: (query) =>
      query.state.data?.data.items.some(
        (result) => result.status !== 'COMPLETE' || !result.feedbackReleased,
      )
        ? 15000
        : false,
    retry: (count, error) =>
      !(error instanceof ApiError && [401, 403].includes(error.status)) && count < 1,
  });
  const results = query.data?.data;
  return (
    <section id="previous-results" className="previous-results" aria-label="Previous results">
      <div className="section-heading">
        <div>
          <h2>Previous results</h2>
          <p>Review your past assessments and marks by question.</p>
        </div>
        <button
          className="refresh-button"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          Refresh results
        </button>
      </div>
      {query.isPending ? (
        <p role="status">Loading previous results...</p>
      ) : query.isError ? (
        <div className="dashboard-alert" role="alert">
          {query.error.message} <button onClick={() => void query.refetch()}>Retry results</button>
        </div>
      ) : !results?.items.length ? (
        <div className="empty-state">
          <h3>No previous results yet.</h3>
          <p>Your submitted assessments will appear here after finalization.</p>
        </div>
      ) : (
        <>
          <div className="results-table-scroll">
            <table className="student-results-table">
              <thead>
                <tr>
                  <th>Assessment</th>
                  <th>Submitted</th>
                  <th>Evaluation</th>
                  <th>Marks</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {results.items.map((result) => (
                  <tr key={result.attemptId}>
                    <td>
                      <strong>{result.assessmentTitle}</strong>
                    </td>
                    <td>{result.finalizedAt ? resultDate(result.finalizedAt) : 'Processing'}</td>
                    <td>
                      {resultStatus(result)}
                      {!result.feedbackReleased && result.resultsReleaseAt && (
                        <small>Release: {resultDate(result.resultsReleaseAt)}</small>
                      )}
                    </td>
                    <td>
                      {result.feedbackReleased && result.totalScore !== null
                        ? `${result.totalScore} / ${result.maximumScore}`
                        : resultStatus(result)}
                    </td>
                    <td>
                      <Link className="result-link" href={`/results/${result.attemptId}`}>
                        View result
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="result-pagination" aria-label="Result pages">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span>
              Page {page} of {Math.max(1, Math.ceil(results.total / results.pageSize))}
            </span>
            <button
              disabled={page * results.pageSize >= results.total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
