import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GEMINI_MODEL, askGemini } from './gemini';

describe('Gemini model default', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('defaults to Flash-Lite for the higher free-tier daily quota', () => {
    expect(DEFAULT_GEMINI_MODEL).toBe('gemini-2.5-flash-lite');
  });

  it('calls the Flash-Lite model id when GEMINI_MODEL is not set', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key-not-real');
    vi.stubEnv('GEMINI_MODEL', '');
    let requestedUrl = '';
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrl = url;
      return {
        ok: true,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(askGemini([{ parts: [{ text: 'hi' }] }])).resolves.toBe('{"ok":true}');
    expect(requestedUrl).toContain('/models/gemini-2.5-flash-lite:generateContent');
  });
});
