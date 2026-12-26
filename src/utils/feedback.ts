import { APP_VERSION } from '../constants/version';

const REPO = 'https://github.com/nikunjsaraf-oss/GTA-6-Tracker';

export type FeedbackKind = 'bug' | 'wrong-pin' | 'feature';

export function feedbackIssueUrl(kind: FeedbackKind, pin?: {
  id: string; title: string; category: string; county?: string | null; approximate?: boolean;
}): string {
  const titles: Record<FeedbackKind, string> = {
    bug: '[Bug] ',
    'wrong-pin': pin ? `[Wrong pin] ${pin.title} (${pin.id})` : '[Wrong pin] ',
    feature: '[Feature] ',
  };
  const body = [
    kind === 'wrong-pin' && pin
      ? `Pin: ${pin.title}\nPin ID: ${pin.id}\nCategory: ${pin.category}\nCounty: ${pin.county ?? 'unknown'}\nLabelled: ${pin.approximate ? 'Approximate' : 'Exact'}\n\nWhere is it really? (describe nearby landmark / correct spot)\n`
      : kind === 'bug'
        ? 'What happened?\n\nWhat did you expect?\n\nSteps to reproduce:\n1. \n'
        : 'What would you like, and why would it help?\n',
    `\n---\nApp version: ${APP_VERSION}\nPage: ${typeof location !== 'undefined' ? location.href : ''}\nDevice/browser: ${typeof navigator !== 'undefined' ? navigator.userAgent : ''}`,
  ].join('');
  const labels = kind === 'bug' ? 'bug' : kind === 'wrong-pin' ? 'pin-data' : 'enhancement';
  return `${REPO}/issues/new?title=${encodeURIComponent(titles[kind])}&body=${encodeURIComponent(body)}&labels=${labels}`;
}

export const CHANGELOG_URL = `${REPO}/blob/main/CHANGELOG.md`;
export const REPO_URL = REPO;
