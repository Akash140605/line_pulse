import { describe, it, expect } from 'vitest';
import { swipeOf, nextTab } from '../src/utils/phoneGestures';

describe('phone gestures', () => {
  it('a quick sideways move is a swipe', () => {
    expect(swipeOf(-120, 10, 250)).toBe('left');
    expect(swipeOf(120, -20, 250)).toBe('right');
  });
  it('a short, slow or slanting move is not', () => {
    expect(swipeOf(-40, 0, 200)).toBe(null);
    expect(swipeOf(-120, 0, 900)).toBe(null);
    expect(swipeOf(-100, 80, 200)).toBe(null);   // mostly a scroll
  });
  it('the next line tab', () => {
    expect(nextTab(5, 0, 'left')).toBe(1);
    expect(nextTab(5, 4, 'left')).toBe(-1);      // at the last line: stays
    expect(nextTab(5, 2, 'right')).toBe(1);
    expect(nextTab(5, 0, 'right')).toBe(-1);
    expect(nextTab(1, 0, 'left')).toBe(-1);
    expect(nextTab(5, -1, 'left')).toBe(-1);     // no tab chosen
  });
});
