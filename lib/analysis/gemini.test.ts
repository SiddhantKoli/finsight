import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GEMINI_MODEL, askGemini, verifyWithKnowledgeBaseAI } from './gemini';
import { extractClaimsLocally } from './claims';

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

describe('Gemini verification precision guard', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('suppresses AI legal violations when the AI score is Low Risk', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key-not-real');
    const ai = {
      riskScore: 5,
      riskLevel: 'Low Risk',
      summary: 'Genuine FD alert.',
      breakdown: [],
      legalViolations: [{ authority: 'RBI', regulation: 'Invented', severity: 'critical', summary: 'x', referenceQuote: null, officialActUrl: 'https://example.com' }],
      citations: [],
    };
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(ai) }] } }] }),
    })));
    const text = 'Your SBI FD maturity amount will be credited tomorrow.';
    const result = await verifyWithKnowledgeBaseAI(text, extractClaimsLocally(text));
    expect(result.score.riskScore).toBe(5);
    expect(result.legalViolations).toEqual([]);
  });
});

describe('Gemini precision prompt (overnight loop hour 6)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('carries shortlink, negated-guarantee and market-news precision rules', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key-not-real');
    let body = '';
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
      body = init.body;
      const ai = { riskScore: 5, riskLevel: 'Low Risk', summary: 'ok', breakdown: [], legalViolations: [], citations: [] };
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(ai) }] } }] }) };
    }));
    const text = 'Razorpay payment link https://rzp.io/l/abc';
    await verifyWithKnowledgeBaseAI(text, extractClaimsLocally(text));
    expect(body).toContain('rzp.io');
    expect(body).toContain('returns are not guaranteed');
    expect(body).toContain('not-investment-advice');
    expect(body).toContain('UNVERIFIABLE');
    expect(body).toContain('@validhdfc');
  });
});
