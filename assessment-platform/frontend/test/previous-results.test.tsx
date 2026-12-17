import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { PreviousResults } from '@/features/results/previous-results';
import { StudentResultDetail } from '@/features/results/student-result-detail';

const summary = {
  attemptId: 'attempt-1',
  assessmentTitle: 'Previous algorithms exam',
  attemptStatus: 'FINALIZED',
  status: 'COMPLETE',
  feedbackReleased: true,
  totalScore: '18',
  maximumScore: '20',
  finalizedAt: '2026-12-17T09:00:00Z',
  computedAt: '2026-12-17T09:00:00Z',
  resultsReleaseAt: '2026-12-17T09:00:00Z',
};
function mount(ui: React.ReactNode) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
    >
      {ui}
    </QueryClientProvider>,
  );
}
describe('student previous results', () => {
  it('shows released scores and links to the student question breakdown', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: { items: [summary], page: 1, pageSize: 10, total: 1 },
              meta: {},
            }),
          ),
      ),
    );
    mount(<PreviousResults />);
    await screen.findByText('18 / 20');
    expect(screen.getByRole('link', { name: 'View result' })).toHaveAttribute(
      'href',
      '/results/attempt-1',
    );
  });
  it('labels withheld marks clearly instead of showing zero or a premature score', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: {
                ...summary,
                feedbackReleased: false,
                totalScore: null,
                questions: [
                  {
                    attemptQuestionId: 'q',
                    title: 'Integer addition',
                    difficulty: 'EASY',
                    score: null,
                    maximumScore: '20',
                    verdict: null,
                  },
                ],
              },
              meta: {},
            }),
          ),
      ),
    );
    mount(<StudentResultDetail attemptId="attempt-1" />);
    await screen.findByText('Marks pending');
    expect(screen.getByText('Awaiting result release')).toBeVisible();
    expect(screen.queryByText('18 / 20 marks')).toBeNull();
  });
  it('reviews submitted answers on the result page without reopening the code editor', async () => {
    const fetch = vi.fn(
      async (path: string) =>
        new Response(
          JSON.stringify({
            data: path.endsWith('/history')
              ? {
                  items: [
                    {
                      id: 'submission',
                      attemptQuestionId: 'q',
                      language: 'PYTHON',
                      purpose: 'FINAL',
                      status: 'COMPLETED',
                      sourceCode: 'print(42)',
                      acceptedAt: summary.finalizedAt,
                    },
                  ],
                }
              : {
                  ...summary,
                  questions: [
                    {
                      attemptQuestionId: 'q',
                      title: 'Print a number',
                      difficulty: 'EASY',
                      score: '18',
                      maximumScore: '20',
                      verdict: 'ACCEPTED',
                    },
                  ],
                },
            meta: {},
          }),
        ),
    );
    vi.stubGlobal('fetch', fetch);
    mount(<StudentResultDetail attemptId="attempt-1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Review your saved answers' }));
    await screen.findByText('print(42)');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.querySelector('a[href="/attempts/attempt-1"]')).toBeNull();
  });
});
