import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AdminLogin } from '@/features/auth/admin-login';
import { QuestionPreview } from '@/features/questions/question-form';
import { AssessmentForm, toLocalInput, toUtc } from '@/features/assessments/assessment-form';
import type { QuestionInput } from '@/types/questions';
import { DeleteQuestionButton } from '@/features/questions/delete-question-button';
import { ErrorState, Pagination } from '@/components/ui/management';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
const ok = (data: unknown) =>
  new Response(JSON.stringify({ data, meta: { serverNow: '2026-10-13T10:00:00.000Z' } }), {
    status: 200,
  });
function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      {children}
    </QueryClientProvider>
  );
}
describe('administration forms and protected previews', () => {
  it('validates login accessibly before contacting the backend', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    render(<AdminLogin />, { wrapper });
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByLabelText('Administrator email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Enter your password.')).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('supports keyboard-safe password visibility', async () => {
    render(<AdminLogin />, { wrapper });
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
  it('shows invalid credentials from the real error contract', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(ok({ csrfToken: 'token' }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              error: { code: 'UNAUTHENTICATED', message: 'Credentials are incorrect.' },
            }),
            { status: 401 },
          ),
        ),
    );
    render(<AdminLogin />, { wrapper });
    await userEvent.type(screen.getByLabelText('Administrator email'), 'staff@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Credentials are incorrect.');
  });
  it('defaults to four questions and the supported three-hour assessment', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(ok({ items: [], page: 1, pageSize: 20, total: 0 })),
    );
    render(<AssessmentForm />, { wrapper });
    expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(180);
    expect(screen.getByLabelText('easy questions')).toHaveValue(2);
    expect(screen.getByLabelText('medium questions')).toHaveValue(1);
    expect(screen.getByLabelText('hard questions')).toHaveValue(1);
    expect(screen.getByLabelText('Python')).toBeChecked();
    expect(screen.getByLabelText('Java')).toBeChecked();
    expect(screen.getByLabelText('C++')).toBeChecked();
    expect(screen.getByLabelText('Use all compatible published questions')).toBeChecked();
  });
  it('clears a duration/schedule error on correction and creates without refreshing', async () => {
    const fetch = vi
      .fn()
      .mockImplementation((url: string, options?: RequestInit) =>
        Promise.resolve(
          ok(
            url.includes('/auth/csrf')
              ? { csrfToken: 'token' }
              : options?.method === 'POST'
                ? { id: 'assessment-1' }
                : { items: [], page: 1, pageSize: 20, total: 0 },
          ),
        ),
      );
    vi.stubGlobal('fetch', fetch);
    render(<AssessmentForm />, { wrapper });
    await userEvent.type(screen.getByLabelText('Assessment title'), 'Coding assessment');
    for (const [label, value] of [
      ['Scheduled start', '2026-12-10T09:00'],
      ['Latest permitted start', '2026-12-10T09:00'],
      ['Closing time', '2026-12-10T10:00'],
    ]) {
      fireEvent.change(screen.getByLabelText(label!), { target: { value } });
    }
    await userEvent.click(screen.getByRole('button', { name: 'Create draft assessment' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Schedule must allow the full duration');
    expect(fetch.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);

    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '60' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create draft assessment' }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/v1/admin/assessments',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"durationSeconds":3600'),
        }),
      ),
    );
  });
  it('clears a previous server error when duration changes and retries the corrected values', async () => {
    const durations: number[] = [];
    const fetch = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes('/auth/csrf')) return Promise.resolve(ok({ csrfToken: 'token' }));
      if (url === '/api/v1/admin/assessments' && options?.method === 'POST') {
        durations.push(JSON.parse(String(options.body)).rule.durationSeconds);
        return Promise.resolve(
          durations.length === 1
            ? new Response(
                JSON.stringify({
                  error: {
                    code: 'VALIDATION_FAILED',
                    message: 'Schedule must admit the full duration',
                  },
                }),
                { status: 422 },
              )
            : ok({ id: 'assessment-1' }),
        );
      }
      return Promise.resolve(ok({ items: [], page: 1, pageSize: 20, total: 0 }));
    });
    vi.stubGlobal('fetch', fetch);
    render(<AssessmentForm />, { wrapper });
    await userEvent.type(screen.getByLabelText('Assessment title'), 'Coding assessment');
    for (const [label, value] of [
      ['Scheduled start', '2026-12-10T09:00'],
      ['Latest permitted start', '2026-12-10T09:00'],
      ['Closing time', '2026-12-10T12:00'],
    ]) {
      fireEvent.change(screen.getByLabelText(label!), { target: { value } });
    }
    await userEvent.click(screen.getByRole('button', { name: 'Create draft assessment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Schedule must admit the full duration',
    );

    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '120' } });
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Create draft assessment' }));
    await waitFor(() => expect(durations).toEqual([10800, 7200]));
  });
  it('changes question pool pages without submitting the assessment form', async () => {
    const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const change = vi.fn();
    render(
      <form onSubmit={submit}>
        <Pagination page={1} pageSize={20} total={417} onChange={change} />
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(change).toHaveBeenCalledWith(2);
    expect(submit).not.toHaveBeenCalled();
  });
  it('retries loading an audience without submitting the assessment form', async () => {
    const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const retry = vi.fn();
    render(
      <form onSubmit={submit}>
        <ErrorState error={new Error('Connection lost')} retry={retry} />
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
  });
  it('confirms question deletion and sends an authenticated revision-checked DELETE', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(ok({ csrfToken: 'token' }))
      .mockResolvedValueOnce(ok({ id: 'question-1', deleted: true }));
    vi.stubGlobal('fetch', fetch);
    const onDeleted = vi.fn();
    render(
      <DeleteQuestionButton
        question={{
          id: 'question-1',
          slug: 'sensor-array',
          title: 'Sensor array',
          revision: 3,
          version: 1,
          versionId: 'version-1',
          archivedAt: null,
          difficulty: 'EASY',
          status: 'PUBLISHED',
          topics: ['Array'],
          maxScore: '10',
        }}
        onDeleted={onDeleted}
      />,
      { wrapper },
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete Sensor array' }));
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'student attempts and results are retained',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete question' }));
    expect(await screen.findByRole('button', { name: 'Delete Sensor array' })).toBeVisible();
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/admin/questions/question-1',
      expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ revision: 3 }),
        headers: expect.objectContaining({
          'X-CSRF-Token': 'token',
          'Idempotency-Key': expect.any(String),
        }),
      }),
    );
    expect(onDeleted).toHaveBeenCalled();
  });
  it('converts local schedule input to persisted UTC without changing the instant', () => {
    const stamp = '2026-10-13T09:00:00.000Z';
    expect(toUtc(toLocalInput(stamp))).toBe(stamp);
    expect(toUtc('')).toBeNull();
  });
  it('previews public problem content while excluding all hidden cases', () => {
    const question: QuestionInput = {
      slug: 'sum',
      title: 'Sum two numbers',
      difficulty: 'EASY',
      topics: ['arrays'],
      tags: [],
      statement: 'Read two numbers and add them.',
      inputFormat: 'Two integers',
      outputFormat: 'One integer',
      constraints: '0 <= n <= 100',
      explanation: 'Add the values.',
      publicExamples: [{ ordinal: 1, input: '2 3', expectedOutput: '5' }],
      maxScore: '10',
      cpuTimeMs: 2000,
      wallTimeMs: 5000,
      memoryLimitKiB: 262144,
      outputLimitBytes: 65536,
      processLimit: 32,
      outputComparison: 'TOKENS',
      templates: [],
      testCases: [
        {
          ordinal: 2,
          visibility: 'HIDDEN',
          input: 'PRIVATE INPUT 8732',
          expectedOutput: 'PRIVATE EXPECTED 9932',
          weight: '2',
        },
      ],
    };
    render(<QuestionPreview open question={question} onClose={vi.fn()} />);
    expect(screen.getByRole('dialog')).toHaveTextContent('Read two numbers and add them.');
    expect(screen.getByText('2 3')).toBeVisible();
    expect(screen.queryByText('PRIVATE INPUT 8732')).not.toBeInTheDocument();
    expect(screen.queryByText('PRIVATE EXPECTED 9932')).not.toBeInTheDocument();
  });
});
