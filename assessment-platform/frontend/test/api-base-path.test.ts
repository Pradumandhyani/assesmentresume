import { afterEach, describe, expect, it, vi } from 'vitest';

const response = (data: unknown) =>
  new Response(JSON.stringify({ data, meta: { requestId: 'test', serverNow: '2026-12-30' } }), {
    headers: { 'Content-Type': 'application/json' },
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('student API deployment paths', () => {
  it.each(['', '/assesment'])('keeps login and CSRF requests together under %s', async (prefix) => {
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', prefix);
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response({ csrfToken: 'test-csrf' }))
      .mockResolvedValueOnce(response({ user: { role: 'STUDENT' } }));
    vi.stubGlobal('fetch', fetch);
    const { studentApi } = await import('@/services/api-client');

    await studentApi.login({ identifier: 'TEST-100', password: 'test-password', remember: false });

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${prefix}/api/v1/auth/csrf`,
      `${prefix}/api/v1/auth/login`,
    ]);
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({
      credentials: 'include',
      cache: 'no-store',
      headers: { 'X-CSRF-Token': 'test-csrf' },
    });
  });

  it('preserves absolute backend URLs used by server-side session checks', async () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/assesment');
    const fetch = vi.fn().mockResolvedValue(response({ user: { role: 'STUDENT' } }));
    vi.stubGlobal('fetch', fetch);
    const { apiRequest } = await import('@/services/api-client');

    await apiRequest('https://api.example.test/api/v1/auth/me', {
      headers: { Cookie: 'test-session=test-token' },
    });

    expect(fetch).toHaveBeenCalledWith(
      'https://api.example.test/api/v1/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({ Cookie: 'test-session=test-token' }),
      }),
    );
  });
});
