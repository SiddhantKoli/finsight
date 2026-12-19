'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Flag, Hand, MessageSquareText, Scale } from 'lucide-react';
import type { Report } from '@/lib/schemas/report';
import { ReportScamButton } from '@/components/report-scam-button';

type Note = {
  id: string;
  kind: 'pattern' | 'law';
  title: string;
  body: string;
  serious: boolean;
  authority?: string;
  regulation?: string;
  href?: string;
  sourceName?: string;
};

type Segment = { text: string; notes: Note[]; key: number };

const SERIOUS_PATTERNS = new Set([
  'Guaranteed returns',
  'Risk-free language',
  'Personal payment request',
  'Unusually high return claim',
  'Claim-vs-proof mismatch',
  'Share OTP / PIN / CVV',
  'Approve a UPI collect / payment request',
  'Install an APK / app from a link',
  'Screen-share / remote access',
]);

/* Which wording pattern a legal violation most plausibly belongs to, when its quote is not literally in the text. */
const lawToPattern: [string, RegExp][] = [
  ['Guaranteed returns', /guarantee|assured|promised return|return/i],
  ['Risk-free language', /risk[ -]?free|zero risk|no risk/i],
  ['Personal payment request', /upi|personal account|payment|deposit/i],
  ['Pressure to act quickly', /urgen|limited slot|pressure|time-limited/i],
  ['Referral incentive', /referral|affiliate|incentive|endorse/i],
  ['Unusually high return claim', /high return|unrealistic|monthly|%/i],
];

function findAt(text: string, part: string | null | undefined) {
  if (!part || part.trim().length < 5) return null;
  const at = text.toLowerCase().indexOf(part.toLowerCase());
  return at >= 0 ? { start: at, end: at + part.length } : null;
}

export function buildSegments(report: Report) {
  const text = report.extractedText;
  type Range = { start: number; end: number; notes: Note[]; pattern?: string };
  const ranges: Range[] = [];

  report.indicators.forEach((item, i) => {
    const hit = findAt(text, item.excerpt);
    if (!hit) return;
    ranges.push({
      ...hit,
      pattern: item.title,
      notes: [{ id: `p${i}`, kind: 'pattern', title: item.title, body: item.why.text, serious: SERIOUS_PATTERNS.has(item.title) }],
    });
  });

  const sourceFor = (authority: string, url?: string) => {
    const kb = report.knowledgeBaseCitations.find((c) => c.issuingAuthority.toLowerCase().includes(authority.split(' ')[0].toLowerCase()));
    return { href: url ?? kb?.url, sourceName: kb ? kb.documentTitle : `${authority} official site` };
  };

  const unattached: Note[] = [];
  report.legalViolations.forEach((v, i) => {
    const kb = sourceFor(v.authority, v.officialActUrl);
    const note: Note = {
      id: `l${i}`,
      kind: 'law',
      title: v.regulation,
      body: v.summary,
      serious: v.severity === 'critical' || v.severity === 'high',
      authority: v.authority,
      regulation: v.regulation,
      href: kb.href,
      sourceName: kb.sourceName,
    };
    const exact = findAt(text, v.referenceQuote);
    if (exact) {
      ranges.push({ ...exact, notes: [note] });
      return;
    }
    const probe = `${v.regulation} ${v.summary} ${v.referenceQuote ?? ''}`;
    for (const [pattern, re] of lawToPattern) {
      const target = ranges.find((r) => r.pattern === pattern);
      if (target && re.test(probe)) {
        target.notes.push(note);
        return;
      }
    }
    unattached.push(note);
  });

  /* Overlapping ranges become one highlight that carries every note, so a phrase is never chopped into fragments. */
  const sorted = [...ranges].sort((x, y) => x.start - y.start);
  const clusters: { start: number; end: number; notes: Note[] }[] = [];
  sorted.forEach((r) => {
    const last = clusters[clusters.length - 1];
    if (last && r.start < last.end) {
      last.end = Math.max(last.end, r.end);
      r.notes.forEach((n) => { if (!last.notes.some((m) => m.id === n.id)) last.notes.push(n); });
    } else clusters.push({ start: r.start, end: r.end, notes: [...r.notes] });
  });

  const segments: Segment[] = [];
  let cursor = 0;
  clusters.forEach((c) => {
    if (c.start > cursor) segments.push({ text: text.slice(cursor, c.start), notes: [], key: segments.length });
    segments.push({ text: text.slice(c.start, c.end), notes: c.notes, key: segments.length });
    cursor = c.end;
  });
  if (cursor < text.length) segments.push({ text: text.slice(cursor), notes: [], key: segments.length });

  return { segments, unattached };
}

type Active = { key: number; x: number; y: number; above: boolean };

export function MessageView({ report, onOpenAnalysis }: { report: Report; onOpenAnalysis: () => void }) {
  const { segments, unattached } = useMemo(() => buildSegments(report), [report]);
  const flagged = segments.filter((s) => s.notes.length > 0);
  const stage = useRef<HTMLDivElement>(null);
  const closer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [active, setActive] = useState<Active | null>(null);

  const cancelClose = useCallback(() => { if (closer.current) clearTimeout(closer.current); }, []);
  const scheduleClose = useCallback(() => {
    cancelClose();
    closer.current = setTimeout(() => setActive(null), 180);
  }, [cancelClose]);

  const open = useCallback((key: number, el: HTMLElement, pointer?: { x: number; y: number }) => {
    cancelClose();
    const box = stage.current?.getBoundingClientRect();
    if (!box) return;
    const rects = Array.from(el.getClientRects());
    const rect = (pointer && rects.find((r) => pointer.y >= r.top && pointer.y <= r.bottom)) || rects[0] || el.getBoundingClientRect();
    const half = Math.min(170, box.width / 2 - 12);
    const x = Math.min(Math.max(rect.left + rect.width / 2 - box.left, half + 4), box.width - half - 4);
    const above = rect.bottom + 270 > window.innerHeight && rect.top > 290;
    setActive({ key, x, y: (above ? rect.top : rect.bottom) - box.top, above });
  }, [cancelClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setActive(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const jumpTo = (key: number) => {
    const el = document.getElementById(`seg-${key}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => { el.focus({ preventScroll: true }); open(key, el); }, 380);
  };

  const current = active ? segments.find((s) => s.key === active.key) : null;
  const lvl = report.score.riskLevel.split(' ')[0].toLowerCase();
  const names = report.score.riskLevel;
  const lawNotes = [...flagged.flatMap((s) => s.notes.filter((n) => n.kind === 'law')), ...unattached];
  const uniqueLaw = lawNotes.filter((n, i, arr) => arr.findIndex((m) => m.regulation === n.regulation) === i);

  return (
    <div className="msg-grid">
      <section aria-label="The message you checked" className="min-w-0">
        <div className="post-stage" ref={stage}>
          <article className="post-card">
            <header className="post-head">
              <span className="post-avatar-dot" aria-hidden="true">?</span>
              <div>
                <p className="post-who">The message you checked</p>
                <p className="post-meta">{report.extractedText.length.toLocaleString('en-IN')} characters, shown in full</p>
              </div>
            </header>
            <p className="post-body">
              {segments.map((seg) =>
                seg.notes.length === 0 ? (
                  <span key={seg.key}>{seg.text}</span>
                ) : (
                  <span
                    key={seg.key}
                    id={`seg-${seg.key}`}
                    role="button"
                    tabIndex={0}
                    aria-haspopup="dialog"
                    aria-expanded={active?.key === seg.key}
                    className={`hl ${seg.notes.some((n) => n.serious) ? 'hl-high' : 'hl-mid'} ${active?.key === seg.key ? 'hl-on' : ''}`}
                    style={{ ['--d' as string]: `${0.5 + seg.key * 0.18}s` }}
                    onMouseEnter={(e) => open(seg.key, e.currentTarget, { x: e.clientX, y: e.clientY })}
                    onMouseLeave={scheduleClose}
                    onFocus={(e) => open(seg.key, e.currentTarget)}
                    onBlur={scheduleClose}
                    onClick={(e) => open(seg.key, e.currentTarget, { x: e.clientX, y: e.clientY })}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(seg.key, e.currentTarget); } }}
                  >
                    {seg.text}
                  </span>
                )
              )}
            </p>
            <footer className="post-foot">
              <Flag size={15} aria-hidden="true" />
              {flagged.length > 0
                ? <span>{flagged.length} {flagged.length === 1 ? 'phrase raises' : 'phrases raise'} concern. Hover or tap a highlight to see why.</span>
                : report.claimProof && report.claimProof.verdict !== 'No red flag found'
                  ? <span>Claim-vs-proof check: {report.claimProof.verdict}. Open full analysis to see why.</span>
                  : <span>No wording patterns flagged. That does not verify the claims.</span>}
            </footer>
          </article>

          {active && current && (
            <div
              role="dialog"
              aria-label="Why this phrase was flagged"
              className={`hl-pop ${active.above ? 'hl-pop-above' : ''}`}
              style={{ left: active.x, top: active.y }}
              onMouseEnter={cancelClose}
              onMouseLeave={scheduleClose}
              onFocus={cancelClose}
              onBlur={scheduleClose}
            >
              <p className="hl-pop-quote">“{current.text.trim()}”</p>
              <ul>
                {current.notes.slice(0, 4).map((n) => (
                  <li key={n.id}>
                    <p className="hl-pop-title">
                      <span className={`dot ${n.serious ? 'dot-high' : 'dot-mid'}`} aria-hidden="true" />
                      {n.kind === 'law' ? n.authority : 'Wording pattern'}
                      <span className="hl-pop-name">{n.kind === 'law' ? n.regulation : n.title}</span>
                    </p>
                    <p className="hl-pop-body">{n.body}</p>
                    {n.kind === 'law' && n.href && (
                      <a className="hl-src" href={n.href} target="_blank" rel="noopener noreferrer">
                        {n.sourceName} <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <p className="msg-note"><Hand size={14} aria-hidden="true" /> Highlights are prompts for checking, not proof of wrongdoing.</p>
      </section>

      <aside className="msg-rail" aria-label="Summary">
        <div className={`rail-card lvl-${lvl}`}>
          <p className="rail-level">{names}</p>
          <p className="rail-score"><span>{report.score.riskScore}</span><small>/100 risk</small></p>
          <div className="rail-bar" role="img" aria-label={`Risk score ${report.score.riskScore} out of 100`}>
            <i style={{ width: `${Math.max(4, report.score.riskScore)}%` }} />
          </div>
          <p className="rail-copy">{report.score.summary}</p>
          <button type="button" className="rail-open" onClick={onOpenAnalysis}>Open full analysis</button>
        </div>

        <ReportScamButton report={report} />

        {flagged.length > 0 && (
          <details className="rail-list rail-disclosure">
            <summary>
              <span className="rail-disclosure-title"><MessageSquareText size={16} aria-hidden="true" /> In this message</span>
              <span className="rail-disclosure-count">{flagged.length} {flagged.length === 1 ? 'phrase' : 'phrases'}</span>
            </summary>
            <ul>
              {flagged.map((s) => (
                <li key={s.key}>
                  <button type="button" onClick={() => jumpTo(s.key)}>
                    <span className={`dot ${s.notes.some((n) => n.serious) ? 'dot-high' : 'dot-mid'}`} aria-hidden="true" />
                    <span className="rail-phrase">{s.text.trim()}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}

        {uniqueLaw.length > 0 && (
          <details className="rail-list rail-disclosure">
            <summary>
              <span className="rail-disclosure-title"><Scale size={16} aria-hidden="true" /> Rules it may break</span>
              <span className="rail-disclosure-count">{uniqueLaw.length} {uniqueLaw.length === 1 ? 'rule' : 'rules'}</span>
            </summary>
            <ul className="rail-laws">
              {uniqueLaw.map((n) => (
                <li key={n.id}>
                  <span className="rail-auth">{n.authority}</span>
                  {n.href ? (
                    <a href={n.href} target="_blank" rel="noopener noreferrer">{n.regulation}<ArrowUpRight size={12} aria-hidden="true" /></a>
                  ) : n.regulation}
                </li>
              ))}
            </ul>
          </details>
        )}
      </aside>
    </div>
  );
}
