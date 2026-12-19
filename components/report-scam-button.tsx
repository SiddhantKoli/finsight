'use client';

import { useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, Check, Download, Flag } from 'lucide-react';
import type { Report } from '@/lib/schemas/report';
import {
  buildScamExample,
  mergeScamExamples,
  parseScamExamples,
  CYBERCRIME_URL,
  SCAM_EXAMPLES_KEY,
  type ScamExample,
} from '@/lib/report-scam';

/**
 * Report button: keeps this checked message as a scam example on this
 * device only (localStorage, exportable as JSON for the test dataset),
 * and points the user to the official portal. We do not report for them.
 */
let cachedRaw: string | null = null;
let cachedExamples: ScamExample[] = [];

function getStoredExamples(): ScamExample[] {
  if (typeof window === 'undefined') return cachedExamples;
  try {
    const raw = window.localStorage.getItem(SCAM_EXAMPLES_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedExamples = parseScamExamples(raw);
    }
  } catch {
    /* storage unavailable; button still links to the official portal */
  }
  return cachedExamples;
}

function subscribeStorage(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

export function ReportScamButton({ report }: { report: Report }) {
  const stored = useSyncExternalStore(subscribeStorage, getStoredExamples, () => cachedExamples);
  const [local, setLocal] = useState<ScamExample[] | null>(null);
  const examples = local ?? stored;
  const saved = examples.some((e) => e.reportId === report.id);

  const save = () => {
    const next = mergeScamExamples(examples, buildScamExample(report));
    setLocal(next);
    try {
      window.localStorage.setItem(SCAM_EXAMPLES_KEY, JSON.stringify(next));
      cachedRaw = JSON.stringify(next);
      cachedExamples = next;
    } catch {
      /* keep in-memory state even if storage is full/blocked */
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(examples, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'finsight-scam-examples.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="report-scam">
      <p className="report-scam-title">Think this is a scam?</p>
      <p className="report-scam-copy">
        Save it as an example on this device to help improve checking, and report it yourself on the
        official portal. For money lost, call <strong>1930</strong> quickly.
      </p>
      <div className="report-scam-actions">
        <button type="button" className="report-scam-save" onClick={save} aria-pressed={saved}>
          {saved ? <Check size={16} aria-hidden="true" /> : <Flag size={16} aria-hidden="true" />}
          {saved ? 'Saved as scam example' : 'Report / save as scam example'}
        </button>
        <a href={CYBERCRIME_URL} target="_blank" rel="noopener noreferrer">
          Report at cybercrime.gov.in <ArrowUpRight size={15} aria-hidden="true" />
        </a>
        {examples.length > 0 && (
          <button type="button" className="report-scam-export" onClick={exportJson}>
            <Download size={15} aria-hidden="true" /> Export saved examples ({examples.length})
          </button>
        )}
      </div>
    </div>
  );
}
