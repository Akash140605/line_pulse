import { describe, it, expect } from 'vitest';
import { leadProblem, platformOf } from '../src/utils/pwaInstall';

describe('Install app form', () => {
  it('a good form passes', () => {
    expect(leadProblem({ name: 'Ravi Kumar', email: 'ravi@dixon.com', mobile: '+91 98765 43210' })).toBe(null);
    expect(leadProblem({ name: 'Ab', email: 'a@b.in', mobile: '09876543210' })).toBe(null);
  });
  it('what the server refuses is refused here too', () => {
    expect(leadProblem({ name: ' ', email: 'a@b.in', mobile: '9876543210' })).toMatch(/name/);
    expect(leadProblem({ name: '12345', email: 'a@b.in', mobile: '9876543210' })).toMatch(/name/);
    expect(leadProblem({ name: 'Ravi', email: 'ravi@', mobile: '9876543210' })).toMatch(/e-mail/);
    expect(leadProblem({ name: 'Ravi', email: 'a@b.in', mobile: '98765' })).toMatch(/mobile/);
    expect(leadProblem({ name: 'Ravi', email: 'a@b.in', mobile: '5876543210' })).toMatch(/mobile/);
  });
  it('the phone for the steps', () => {
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; SM-A546E) Chrome/131 Mobile')).toBe('android');
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1')).toBe('ios');
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131')).toBe('desktop');
  });
});
