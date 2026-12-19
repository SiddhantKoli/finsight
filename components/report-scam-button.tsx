'use client';

import { useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, Check, Download, Flag } from 'lucide-react';
import type { Report } from '@/lib/schemas/report';
import {
  buildScamExample,
  isScamExampleSaved,
  mergeScamExampleLists,
  mergeScamExamples,
  parseScamExamples,
  removeScamExample,
  CYBERCRIME_URL,
  SCAM_EXAMPLES_KEY,
  type ScamExample,
} from '@/lib/report-scam';

/**
 * Report button: keeps this checked message as a scam example on this
 * device only (localStorage, exportable as JSON for the test dataset),
 * and points the user to the official portal. We do not report for them.
 *
 * Storage is the source of truth: every toggle re-reads localStorage and
 * merges with what is there, so a save in another tab is never clobbered,
 * and "Saved" is only shown after the write actually succeeded.
 */
let cachedRaw: string | null = null;
let cachedExamples: ScamExample[] = [];
const listeners = new Set<() => void>();

function readStoredExamples(): ScamExample[] {
  try {
    return parseScamExamples(window.localStorage.getItem(SCAM_EXAMPLES_KEY));
  } catch {
    return [];
  }
}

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
  listeners.add(callback);
  window.addEventListener('storage', callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', callback);
  };
}

function notifyStorageChanged() {
  for (const listener of listeners) listener();
}

/** Write and verify; returns false instead of pretending it saved. */
function writeStoredExamples(next: ScamExample[]): boolean {
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(SCAM_EXAMPLES_KEY, raw);
    const readBack = parseScamExamples(window.localStorage.getItem(SCAM_EXAMPLES_KEY));
    if (readBack.length !== next.length) return false;
    cachedRaw = raw;
    cachedExamples = next;
    notifyStorageChanged();
    return true;
  } catch {
    return false;
  }
}

export function ReportScamButton({ report }: { report: Report }) {
  const examples = useSyncExternalStore(subscribeStorage, getStoredExamples, () => cachedExamples);
  const [error, setError] = useState<string | null>(null);
  const example = buildScamExample(report);
  const saved = isScamExampleSaved(examples, example);

  const toggle = () => {
    // Merge with the freshest stored list so another tab's saves survive.
    const fresh = mergeScamExampleLists(readStoredExamples(), examples);
    const next = saved ? removeScamExample(fresh, example.contentHash) : mergeScamExamples(fresh, example);
    if (writeStoredExamples(next)) {
      setError(null);
    } else {
      setError(
        saved
          ? 'Could not remove it — this browser blocked the storage change. It is still saved on this device.'
          : 'Could not save on this device — storage is full or blocked. Nothing was saved; you can still report it on the official portal.',
      );
    }
  };

  const exportJson = () => {
    const current = mergeScamExampleLists(readStoredExamples(), examples);
    const blob = new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'finsight-scam-examples.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoking immediately can cancel the download in some browsers.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="report-scam">
      <p className="report-scam-title">Think this is a scam?</p>
      <p className="report-scam-copy">
        Save it as an example on this device to help improve checking, and report it yourself on the
        official portal. For money lost, call <strong>1930</strong> quickly.
      </p>
      <div className="report-scam-actions">
        <button type="button" className="report-scam-save" onClick={toggle} aria-pressed={saved}>
          {saved ? <Check size={16} aria-hidden="true" /> : <Flag size={16} aria-hidden="true" />}
          {saved ? 'Saved as scam example — tap to remove' : 'Report / save as scam example'}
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
      {error && (
        <p className="report-scam-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
