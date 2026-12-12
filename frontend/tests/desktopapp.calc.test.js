import { describe, it, expect } from 'vitest';
import { appUrl, isLan, desktopCmd } from '../src/utils/desktopApp';

describe('desktop app (.cmd)', () => {
  it('the dashboard address', () => {
    expect(appUrl('http://192.168.2.162:8080/ems-dashboard/frontend/dist/')).toBe('http://192.168.2.162:8080/ems-dashboard/frontend/dist/');
    expect(appUrl('http://192.168.2.111:8080/ems-dashboard/frontend/dist/index.html?x=1#p')).toBe('http://192.168.2.111:8080/ems-dashboard/frontend/dist/');
    expect(appUrl('https://abc-def.trycloudflare.com/ems-dashboard/frontend/dist')).toBe('https://abc-def.trycloudflare.com/ems-dashboard/frontend/dist/');
  });
  it('an address that could break out of the file is refused', () => {
    expect(appUrl('http://a.b/x" & del *')).toBe(null);
    expect(appUrl('http://a.b/%TEMP%/')).toBe(null);
    expect(appUrl('javascript:alert(1)')).toBe(null);
    expect(() => desktopCmd('http://a.b/x&calc', 'x')).toThrow();
  });
  it('LAN or internet', () => {
    expect(isLan('http://192.168.2.162:8080/x/')).toBe(true);
    expect(isLan('http://10.1.2.3/x/')).toBe(true);
    expect(isLan('http://172.20.0.1/x/')).toBe(true);
    expect(isLan('https://abc.trycloudflare.com/x/')).toBe(false);
  });
  it('the file: Windows line ends, the address and the icon name, Edge first', () => {
    const t = desktopCmd('http://192.168.2.162:8080/ems-dashboard/frontend/dist/', 'Line Pulse "LAN" & more');
    expect(t.split('\r\n')[0]).toBe('@echo off');
    expect(t).toContain('set "APP=http://192.168.2.162:8080/ems-dashboard/frontend/dist/"');
    expect(t).toContain('set "LPNAME=Line Pulse LAN  more"');
    expect(t.indexOf('msedge.exe')).toBeLessThan(t.indexOf('chrome.exe'));
    expect(t).toContain('--app="%APP%"');
  });
});
