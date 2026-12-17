import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssessmentWorkspace } from '@/features/attempts/assessment-workspace';
import { ApiError } from '@/services/api-client';
import { attemptApi, type Attempt, type Envelope, type Question } from '@/services/attempt-api';

const navigation = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => navigation }));
vi.mock('next/dynamic', () => ({
  default: () =>
    function Editor({
      source,
      onChange,
      readOnly,
    }: {
      source: string;
      onChange: (value: string) => void;
      readOnly: boolean;
    }) {
      return (
        <textarea
          aria-label="Code editor"
          value={source}
          onChange={(event) => onChange(event.target.value)}
          readOnly={readOnly}
        />
      );
    },
}));
vi.mock('@/services/attempt-api', () => ({
  attemptApi: {
    get: vi.fn(),
    question: vi.fn(),
    heartbeat: vi.fn(),
    finalize: vi.fn(),
    save: vi.fn(),
    execute: vi.fn(),
    submission: vi.fn(),
  },
}));

const attemptId = 'a2400000-0000-4000-8000-000000000001';
const questionId = 'a2400000-0000-4000-8000-000000000002';
const submissionId = 'a2400000-0000-4000-8000-000000000003';
const serverNow = '2026-12-05T10:00:00Z';
const meta = { serverNow, requestId: 'connectivity-test' };
const disconnected = new ApiError(0, 'NETWORK_ERROR', 'Unable to connect. Try again.');
const attempt: Attempt = {
  id: attemptId,
  assessmentId: 'assessment-1',
  assessmentTitle: 'Coding assessment',
  status: 'IN_PROGRESS',
  stateVersion: 1,
  startedAt: serverNow,
  expiresAt: '2026-12-05T13:00:00Z',
  finalizedAt: null,
  capabilities: {
    executionAvailable: true,
    submissionReviewAllowed: true,
    message: 'Execution workers are ready.',
  },
  rules: {
    durationSeconds: 10800,
    easyCount: 2,
    mediumCount: 1,
    hardCount: 1,
    allowedLanguages: ['PYTHON'],
    maxSourceBytes: 65536,
    gradingPolicyVersion: 'v1',
    allocationPolicyVersion: 'v1',
  },
  questions: [
    {
      id: questionId,
      position: 1,
      questionVersionId: 'version-1',
      title: 'Print a number',
      difficulty: 'EASY',
      selectedLanguage: 'PYTHON',
      finalSubmissionId: null,
      hasDraft: false,
      hasSubmission: false,
    },
  ],
  drafts: [],
};
const question: Question = {
  attemptQuestionId: questionId,
  questionVersionId: 'version-1',
  title: 'Print a number',
  difficulty: 'EASY',
  statement: 'Print 42.',
  inputFormat: 'None',
  outputFormat: 'A number',
  constraints: 'None',
  explanation: null,
  cpuTimeMs: 1000,
  wallTimeMs: 2000,
  memoryLimitKiB: 262144,
  outputLimitBytes: 65536,
  maxScore: '10',
  templates: [{ language: 'PYTHON', starterCode: '# Write your code', toolchainId: 'python' }],
  publicTestCases: [],
  topics: [],
  tags: [],
  samplesAvailable: true,
};
let monotonic = 1000;
const clients: QueryClient[] = [];
function setup(overrides: Partial<Attempt> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: 0 } },
  });
  clients.push(client);
  const response: Envelope<Attempt> = {
    data: { ...attempt, ...overrides },
    meta,
    timing: { receivedAt: monotonic, roundTripMs: 0 },
  };
  client.setQueryData(['session'], {
    data: { student: { id: 'student-1', externalId: 'ID-001', displayName: 'Student One' } },
    meta,
  });
  client.setQueryData(['attempt', attemptId], response);
  client.setQueryData(['question', attemptId, questionId], { data: question, meta });
  render(
    <QueryClientProvider client={client}>
      <AssessmentWorkspace attemptId={attemptId} />
    </QueryClientProvider>,
  );
  return { client, response };
}
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  monotonic = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => monotonic);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  vi.mocked(attemptApi.get).mockRejectedValue(disconnected);
  vi.mocked(attemptApi.save).mockRejectedValue(disconnected);
  vi.mocked(attemptApi.execute).mockRejectedValue(disconnected);
  vi.mocked(attemptApi.heartbeat).mockRejectedValue(disconnected);
  vi.mocked(attemptApi.finalize).mockRejectedValue(disconnected);
});
afterEach(() => {
  clients.forEach((client) => client.clear());
  clients.length = 0;
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe('assessment connection recovery', () => {
  it('keeps code and execution retries available after the clock freshness window expires offline', async () => {
    setup();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      onlineManager.setOnline(false);
      window.dispatchEvent(new Event('offline'));
      monotonic += 21000;
    });
    await screen.findByText(
      'Confirming the server clock. You can keep working while we reconnect.',
    );

    const editor = screen.getByRole('textbox', { name: 'Code editor' });
    expect(editor).not.toHaveAttribute('readonly');
    fireEvent.change(editor, { target: { value: 'print(42)' } });
    expect(editor).toHaveValue('print(42)');
    expect(sessionStorage.getItem(`assessment-pending:student-1:${attemptId}`)).toContain(
      'print(42)',
    );
    for (const name of ['Run Code', 'Submit Solution', 'Submit Assessment'])
      expect(screen.getByRole('button', { name })).toBeEnabled();

    for (const name of ['Run Code', 'Submit Solution']) {
      fireEvent.click(screen.getByRole('button', { name }));
      await screen.findByRole('alert');
      await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
    }
    expect(vi.mocked(attemptApi.execute).mock.calls.map((call) => [call[3], call[5]])).toEqual([
      ['print(42)', 'RUN_PUBLIC'],
      ['print(42)', 'SUBMIT'],
    ]);

    vi.mocked(attemptApi.execute).mockResolvedValue({
      meta,
      data: {
        id: submissionId,
        attemptId,
        attemptQuestionId: questionId,
        questionVersionId: 'version-1',
        purpose: 'RUN_PUBLIC',
        language: 'PYTHON',
        status: 'COMPLETED',
        acceptedAt: serverNow,
        completedAt: serverNow,
        feedbackReleased: true,
        result: null,
      },
    });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    act(() => onlineManager.setOnline(true));
    fireEvent.click(screen.getByRole('button', { name: 'Run Code' }));
    await waitFor(() => expect(attemptApi.execute).toHaveBeenCalledTimes(3));
    expect(vi.mocked(attemptApi.execute).mock.calls[2]![4]).toBe(
      vi.mocked(attemptApi.execute).mock.calls[0]![4],
    );
    expect(editor).toHaveValue('print(42)');
  });

  it('keeps actions available when returning to a tab while time synchronization is unavailable', async () => {
    setup();
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await screen.findByText(
      'Confirming the server clock. You can keep working while we reconnect.',
    );
    expect(screen.getByRole('textbox', { name: 'Code editor' })).not.toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Run Code' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Submit Solution' })).toBeEnabled();
  });

  it('closes the editor at the deadline while retaining unsent recovery drafts offline', async () => {
    setup({ expiresAt: '2026-12-05T10:00:30Z' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Code editor' }), {
      target: { value: 'print(42)' },
    });
    act(() => {
      onlineManager.setOnline(false);
      monotonic += 31000;
    });
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/dashboard'));
    expect(screen.queryByRole('textbox', { name: 'Code editor' })).toBeNull();
    expect(sessionStorage.getItem(`assessment-pending:student-1:${attemptId}`)).toContain(
      'print(42)',
    );
  });

  it.each(['FINALIZING', 'FINALIZED', 'VOIDED'] as const)(
    'returns %s attempts to the dashboard without mounting an editor',
    async (status) => {
      setup({ status });
      await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/dashboard'));
      expect(screen.queryByRole('textbox', { name: 'Code editor' })).toBeNull();
      expect(attemptApi.heartbeat).not.toHaveBeenCalled();
    },
  );

  it('closes an active editor when another tab or server reconciliation completes the attempt', async () => {
    const { client, response } = setup();
    await screen.findByRole('textbox', { name: 'Code editor' });
    act(() => {
      client.setQueryData(['attempt', attemptId], {
        ...response,
        data: { ...response.data, status: 'FINALIZING' },
      });
    });
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/dashboard'));
    expect(screen.queryByRole('textbox', { name: 'Code editor' })).toBeNull();
  });

  it('waits for final submission confirmation before returning to the dashboard', async () => {
    let confirm!: (response: Envelope<Attempt>) => void;
    vi.mocked(attemptApi.finalize).mockImplementation(
      () =>
        new Promise((resolve) => {
          confirm = resolve;
        }),
    );
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Submit Assessment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit final answers' }));
    await waitFor(() => expect(attemptApi.finalize).toHaveBeenCalledTimes(1));
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Code editor' })).toBeVisible();
    act(() => confirm({ meta, data: { ...attempt, status: 'FINALIZING' } }));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/dashboard'));
    expect(screen.queryByRole('textbox', { name: 'Code editor' })).toBeNull();
  });

  it('keeps the attempt open when final submission is not confirmed', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Submit Assessment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit final answers' }));
    await screen.findAllByRole('alert');
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Code editor' })).toBeVisible();
  });

  it('preserves server execution availability checks', () => {
    setup({ capabilities: { ...attempt.capabilities, executionAvailable: false } });
    expect(screen.getByRole('button', { name: 'Run Code' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Submit Solution' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Submit Assessment' })).toBeEnabled();
  });
});
