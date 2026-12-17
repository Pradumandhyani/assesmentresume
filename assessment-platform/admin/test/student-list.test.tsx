import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StudentList } from '@/features/students/student-list';

const ok = (data: unknown) => new Response(JSON.stringify({ data, meta: {} }));
const institutions = [
  { id: 'college-a', institutionId: 'A', name: 'College A' },
  { id: 'college-b', institutionId: 'B', name: 'College B' },
  { id: 'empty-college', institutionId: 'EMPTY', name: 'Empty College' },
];
const option = (name: string) => ({ name, studentCount: 21 });

function setup(institutionId?: string) {
  const fetch = vi.fn(async (path: string) => {
    const url = new URL(path, 'http://localhost');
    const institution = url.searchParams.get('institutionId');
    const course = url.searchParams.get('course');
    if (url.pathname.endsWith('/filters')) {
      const scoped = institution === 'college-a' || institution === 'college-b';
      return ok({
        institutions,
        courses: !scoped
          ? []
          : institution === 'college-a'
            ? [option('CSE'), option('MBA')]
            : [option('BBA')],
        cohorts: !scoped
          ? []
          : institution === 'college-b'
            ? [option('2030')]
            : course === 'MBA'
              ? [option('2028')]
              : [option('2026'), option('2027')],
      });
    }
    const page = Number(url.searchParams.get('page') ?? 1);
    const scope = [institution ?? 'all', course, url.searchParams.get('cohort')]
      .filter(Boolean)
      .join(' / ');
    return ok({
      items:
        institution === 'empty-college'
          ? []
          : [
              {
                id: `student-${page}`,
                externalId: `ID-${page}`,
                displayName: `${scope} student ${page}`,
                course: course ?? 'CSE',
                cohort: '2026',
                isActive: true,
                assignments: [],
              },
            ],
      total: institution === 'empty-college' ? 0 : 21,
      page,
      pageSize: 20,
    });
  });
  vi.stubGlobal('fetch', fetch);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudentList {...(institutionId ? { institutionId } : {})} />
    </QueryClientProvider>,
  );
  return fetch;
}

describe('student institution, course and batch filters', () => {
  it('loads dependent options and resets batches and pagination as the scope changes', async () => {
    const fetch = setup();
    await screen.findByText('all student 1');
    expect(screen.getByLabelText('Course')).toBeDisabled();
    expect(screen.getByLabelText('Batch / Cohort')).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('Institution'), 'college-a');
    await screen.findByText('college-a student 1');
    await waitFor(() => expect(screen.getByLabelText('Course')).toBeEnabled());
    expect(within(screen.getByLabelText('Course')).queryByText(/BBA/)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Course'), 'CSE');
    await screen.findByText('college-a / CSE student 1');
    await waitFor(() => expect(screen.getByLabelText('Batch / Cohort')).toBeEnabled());
    await userEvent.selectOptions(screen.getByLabelText('Batch / Cohort'), '2026');
    await screen.findByText('college-a / CSE / 2026 student 1');
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('college-a / CSE / 2026 student 2');
    await userEvent.selectOptions(screen.getByLabelText('Batch / Cohort'), '2027');
    await screen.findByText('college-a / CSE / 2027 student 1');
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('college-a / CSE / 2027 student 2');
    await userEvent.selectOptions(screen.getByLabelText('Course'), 'MBA');
    await screen.findByText('college-a / MBA student 1');
    expect(screen.getByLabelText('Batch / Cohort')).toHaveValue('');
    await waitFor(() => expect(screen.getByLabelText('Batch / Cohort')).toBeEnabled());
    expect(
      within(screen.getByLabelText('Batch / Cohort')).queryByText(/2026/),
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Batch / Cohort'), '2028');
    await screen.findByText('college-a / MBA / 2028 student 1');
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('college-a / MBA / 2028 student 2');
    await userEvent.selectOptions(screen.getByLabelText('Institution'), 'college-b');
    await screen.findByText('college-b student 1');
    expect(screen.getByLabelText('Course')).toHaveValue('');
    expect(screen.getByLabelText('Batch / Cohort')).toHaveValue('');
    await waitFor(() => expect(screen.getByLabelText('Course')).toBeEnabled());
    expect(within(screen.getByLabelText('Course')).getByText(/BBA/)).toBeInTheDocument();
    expect(within(screen.getByLabelText('Course')).queryByText(/CSE|MBA/)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Institution'), '');
    await screen.findByText('all student 1');
    expect(screen.getByLabelText('Course')).toBeDisabled();
    expect(screen.getByLabelText('Batch / Cohort')).toBeDisabled();
    const requests = fetch.mock.calls
      .map(([path]) => new URL(path, 'http://localhost'))
      .filter((url) => url.pathname.endsWith('/students'));
    expect(
      requests.some(
        (url) =>
          url.searchParams.get('institutionId') === 'college-b' &&
          (url.searchParams.has('course') || url.searchParams.has('cohort')),
      ),
    ).toBe(false);
  });

  it('keeps an institution detail scoped while allowing course, batch, search and access filters', async () => {
    const fetch = setup('college-a');
    await screen.findByText('college-a student 1');
    expect(screen.queryByLabelText('Institution')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Course')).toBeEnabled());
    await userEvent.selectOptions(screen.getByLabelText('Course'), 'CSE');
    await screen.findByText('college-a / CSE student 1');
    await waitFor(() => expect(screen.getByLabelText('Batch / Cohort')).toBeEnabled());
    await userEvent.selectOptions(screen.getByLabelText('Batch / Cohort'), '2026');
    await screen.findByText('college-a / CSE / 2026 student 1');
    await userEvent.type(screen.getByLabelText('Search students'), 'Alex');
    await userEvent.selectOptions(screen.getByLabelText('Filter student access'), 'false');
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(([path]) => {
          const url = new URL(path, 'http://localhost');
          return (
            url.pathname.endsWith('/students') &&
            url.searchParams.get('institutionId') === 'college-a' &&
            url.searchParams.get('course') === 'CSE' &&
            url.searchParams.get('cohort') === '2026' &&
            url.searchParams.get('search') === 'Alex' &&
            url.searchParams.get('active') === 'false' &&
            url.searchParams.get('page') === '1'
          );
        }),
      ).toBe(true),
    );
    expect(fetch.mock.calls.every(([path]) => path.includes('institutionId=college-a'))).toBe(true);
  });

  it('handles an institution without students or filter options', async () => {
    setup();
    await screen.findByText('all student 1');
    await userEvent.selectOptions(screen.getByLabelText('Institution'), 'empty-college');
    await screen.findByText('No matching students');
    await waitFor(() => expect(screen.getByLabelText('Course')).toBeEnabled());
    expect(within(screen.getByLabelText('Course')).getAllByRole('option')).toHaveLength(1);
    expect(within(screen.getByLabelText('Batch / Cohort')).getAllByRole('option')).toHaveLength(1);
  });
});
