import { describe, it, expect } from 'vitest';
import { notesShown, NOTE_CATS } from '../src/utils/adminNotes';

const N = [
  { id: 'a', cat: 'Tunnel', title: 'Remote access', body: 'quick tunnel address changes', pinned: false },
  { id: 'b', cat: 'Servers', title: 'Two web servers', body: '.111 and .162', pinned: true },
  { id: 'c', cat: 'Database', title: 'Settings database', body: 'EMS_LinePulse_App on .162', pinned: false },
  { id: 'd', cat: 'Nope', title: 'Misc', body: 'x', pinned: false },
];
describe('admin notes', () => {
  it('pinned first, then in section order, unknown section last', () => {
    expect(notesShown(N).map((n) => n.id)).toEqual(['b', 'c', 'a', 'd']);
  });
  it('a section alone', () => { expect(notesShown(N, { cat: 'Tunnel' }).map((n) => n.id)).toEqual(['a']); });
  it('search: every word, in title, text or section', () => {
    expect(notesShown(N, { q: '162 settings' }).map((n) => n.id)).toEqual(['c']);
    expect(notesShown(N, { q: 'TUNNEL' }).map((n) => n.id)).toEqual(['a']);
    expect(notesShown(N, { q: 'nothing-like-this' })).toEqual([]);
  });
  it('the sections match the server list', () => { expect(NOTE_CATS.length).toBe(10); expect(NOTE_CATS.includes('Other')).toBe(true); });
});
