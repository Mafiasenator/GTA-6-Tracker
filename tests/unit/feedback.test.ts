import { describe, expect, it } from 'vitest';
import { feedbackIssueUrl } from '../../src/utils/feedback';
import { validateBackupJson } from '../../src/utils/storage';

describe('feedback issue links', () => {
  it('prefills wrong-pin details', () => {
    const url = new URL(feedbackIssueUrl('wrong-pin', {
      id: 'pin-1', title: 'Safe (underwater facility)', category: 'Safes', county: 'Leonida Keys', approximate: false,
    }));
    expect(url.hostname).toBe('github.com');
    expect(url.searchParams.get('title')).toContain('pin-1');
    expect(url.searchParams.get('body')).toContain('Leonida Keys');
    expect(url.searchParams.get('labels')).toBe('pin-data');
  });
  it('bug and feature links are prefilled', () => {
    expect(new URL(feedbackIssueUrl('bug')).searchParams.get('body')).toContain('Steps to reproduce');
    expect(new URL(feedbackIssueUrl('feature')).searchParams.get('labels')).toBe('enhancement');
  });
});

describe('corrupt backup recovery', () => {
  it('rejects non-backup JSON instead of wiping progress', () => {
    expect(validateBackupJson('{"hello":1}').valid).toBe(false);
    expect(validateBackupJson('not json').valid).toBe(false);
    expect(validateBackupJson('[1,2]').valid).toBe(false);
  });
});
