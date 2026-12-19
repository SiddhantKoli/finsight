import { NextResponse } from 'next/server';
import { z } from 'zod';
import { assembleReport } from '@/lib/analysis/report';
import { extractImageWithOcr } from '@/lib/analysis/ocr';
import { extractImageWithVision, extractClaimsWithAI, verifyWithKnowledgeBaseAI } from '@/lib/analysis/gemini';
import { fetchReadablePage, resolveFinalUrl } from '@/lib/analysis/url';
import { extractUrls } from '@/lib/analysis/claim-proof';
import { saveReport } from '@/lib/analysis/store';
import { redactSensitive } from '@/lib/privacy/redact';
import { imageFileSchema, textInputSchema, urlInputSchema } from '@/lib/schemas/input';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const mode = z.enum(['image', 'text', 'url']).parse(form.get('mode'));
    let text = '';
    let sourceUrl: string | undefined;
    let finalUrl: string | undefined;
    let redirectChain: string[] | undefined;
    let resolvedLinks: { submittedUrl: string; finalUrl: string; redirectChain: string[] }[] | undefined;

    const hasAiKey = Boolean(process.env.GEMINI_API_KEY);

    if (mode === 'text') {
      text = textInputSchema.parse(form.get('text'));
    }

    if (mode === 'url') {
      const raw = urlInputSchema.parse(form.get('url'));
      const page = await fetchReadablePage(raw);
      text = page.text;
      sourceUrl = raw;
      finalUrl = page.url;
      redirectChain = page.redirectChain;
    }

    if (mode === 'image') {
      const file = form.get('image');
      if (!(file instanceof File)) throw new Error('Choose a PNG or JPG screenshot to check.');
      if (!['image/png', 'image/jpeg'].includes(file.type)) throw new Error('Choose a PNG or JPG screenshot.');
      if (file.size > 5 * 1024 * 1024) throw new Error('The image is over 5 MB. Choose a smaller screenshot.');
      imageFileSchema.parse({ type: file.type, size: file.size });

      const buffer = Buffer.from(await file.arrayBuffer());
      const validSignature =
        file.type === 'image/png'
          ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
      if (!validSignature) throw new Error('This file does not appear to be a valid PNG or JPG image.');

      const localText = await extractImageWithOcr(buffer);
      if (localText.trim().length < 15) {
        throw new Error('OCR found no readable text. Try a clearer screenshot or paste the text.');
      }

      const screened = redactSensitive(localText);
      text =
        hasAiKey && screened === localText
          ? await extractImageWithVision(buffer, file.type as 'image/png' | 'image/jpeg')
          : localText;
    }

    text = redactSensitive(text).trim();
    if (text.length < 15) throw new Error('There is not enough readable text to assess. Paste more of the post.');

    const claims = hasAiKey ? await extractClaimsWithAI(text) : undefined;
    const verifiedResults = claims ? await verifyWithKnowledgeBaseAI(text, claims) : undefined;

    if (!finalUrl) {
      // Follow every embedded link (up to five), not just the first: an
      // official-looking first link must not hide a fake second one.
      // Links beyond five are still checked by their submitted domain.
      const embedded = extractUrls(text).slice(0, 5);
      const settled = await Promise.allSettled(
        embedded.map(async (submittedUrl) => ({ submittedUrl, ...(await resolveFinalUrl(submittedUrl)) })),
      );
      resolvedLinks = settled
        .filter((r): r is PromiseFulfilledResult<{ submittedUrl: string; finalUrl: string; redirectChain: string[] }> => r.status === 'fulfilled')
        .map((r) => r.value);
      if (resolvedLinks.length > 0) {
        finalUrl = resolvedLinks[0].finalUrl;
        redirectChain = resolvedLinks.flatMap((l) => l.redirectChain);
      }
    }

    const report = assembleReport(text, {
      inputMode: mode,
      claims,
      sourceUrl,
      finalUrl,
      redirectChain,
      resolvedLinks,
      verifiedResults,
    });

    saveReport(report);
    return NextResponse.json({ id: report.id, report });
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message ?? 'Invalid input.'
        : error instanceof Error
        ? error.message
        : 'Analysis failed. Try again.';
    const status =
      error instanceof z.ZodError || /URL|file|image|OCR|page|text|redirect|private|network|public/i.test(message)
        ? 400
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
