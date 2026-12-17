import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ResultList } from '@/features/results/result-list';
import { ResultDetail } from '@/features/results/result-detail';

const ok = (data: unknown) => new Response(JSON.stringify({ data, meta: {} }));
const analytics = {
  completionRate: 0.5,
  scoreDistribution: [{ range: '50–74%', count: 1 }],
  difficulty: [],
  topics: [],
  questions: [],
};
const result = {
  id: 'result',
  attemptId: 'attempt',
  studentName: 'Avery',
  externalId: 'ID-1',
  assessmentId: 'assessment',
  assessmentTitle: 'Algorithms',
  institution: { id: 'college-a', institutionId: 'A', name: 'College A' },
  course: 'CSE',
  cohort: '2026',
  status: 'COMPLETE',
  totalScore: '7',
  maximumScore: '10',
  computedAt: '2026-12-17T10:00:00Z',
  startedAt: '2026-12-17T09:00:00Z',
  finalizedAt: '2026-12-17T10:00:00Z',
  gradingPolicyVersion: 'best-valid',
  questions: [
    {
      attemptQuestionId: 'question',
      finalSubmissionId: 'submission',
      title: 'Integer addition',
      difficulty: 'EASY',
      topics: ['arrays'],
      score: '7',
      maximumScore: '10',
      verdict: 'WRONG_ANSWER',
      submissionId: 'submission',
    },
  ],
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
describe('result analysis', () => {
  it('cascades institution/course/batch filters and exports exactly the selected scope', async () => {
    const fetch = vi.fn(async (path: string) => {
      const url = new URL(path, 'http://localhost');
      if (url.pathname.endsWith('/export'))
        return new Response('Student,Score\nAvery,7', { headers: { 'content-type': 'text/csv' } });
      if (url.pathname.endsWith('/filters'))
        return ok({
          institutions: [
            result.institution,
            { id: 'college-b', institutionId: 'B', name: 'College B' },
          ],
          courses: url.searchParams.has('institutionId') ? [{ name: 'CSE', studentCount: 1 }] : [],
          cohorts: [{ name: '2026', studentCount: 1 }],
        });
      if (url.pathname.endsWith('/assessments'))
        return ok({ items: [], total: 0, page: 1, pageSize: 100 });
      return ok({ items: [result], total: 1, page: 1, pageSize: 20, analytics });
    });
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: vi.fn(() => 'blob:results'),
        revokeObjectURL: vi.fn(),
      }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    mount(<ResultList />);
    await screen.findByText('Avery');
    expect(screen.getByLabelText('Course')).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('Institution'), 'college-a');
    await waitFor(() => expect(screen.getByLabelText('Course')).toBeEnabled());
    await userEvent.selectOptions(screen.getByLabelText('Course'), 'CSE');
    await userEvent.selectOptions(screen.getByLabelText('Batch / Cohort'), '2026');
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(
          ([path]) =>
            path.includes('/results/export?') &&
            path.includes('institutionId=college-a') &&
            path.includes('course=CSE') &&
            path.includes('cohort=2026'),
        ),
      ).toBe(true),
    );
    expect(screen.getByRole('link', { name: 'View analysis' })).toHaveAttribute(
      'href',
      '/results/attempts/attempt',
    );
    await userEvent.selectOptions(screen.getByLabelText('Institution'), 'college-b');
    expect(screen.getByLabelText('Course')).toHaveValue('');
    expect(screen.getByLabelText('Batch / Cohort')).toHaveValue('');
  });
  it('shows question marks and retrieves code only when the admin opens a submission', async () => {
    const fetch = vi.fn(async (path: string) => {
      if (path.includes('/results/')) return ok(result);
      if (path.includes('/submissions/submission'))
        return ok({
          sourceCode: 'print("<script>student code</script>")',
          language: 'PYTHON',
          result: null,
        });
      return ok({
        items: [
          {
            id: 'submission',
            attemptQuestionId: 'question',
            questionTitle: 'Integer addition',
            purpose: 'SUBMIT',
            language: 'PYTHON',
            status: 'COMPLETED',
            acceptedAt: result.computedAt,
            result: { verdict: 'WRONG_ANSWER', passedCount: 3, totalCount: 4, score: '7' },
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      });
    });
    vi.stubGlobal('fetch', fetch);
    mount(<ResultDetail attemptId="attempt" />);
    await screen.findByRole('heading', { name: '7 / 10 marks' });
    await screen.findByText('Used for final grade');
    expect(fetch.mock.calls.some(([path]) => path.includes('/submissions/submission'))).toBe(false);
    expect(fetch.mock.calls.some(([path]) => path.includes('attemptId=attempt'))).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'View code' }));
    await screen.findByText('print("<script>student code</script>")');
    expect(document.querySelector('script')).toBeNull();
  });
});
