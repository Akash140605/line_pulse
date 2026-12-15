import { describe, it, expect } from 'vitest';
import { MGMT_CATALOG } from '../src/utils/uiSettings';
import { KPI_ONLY_PAGES, KPI_ONLY_FLAG } from '../src/utils/kpiCatalog';

describe('KPI-only login', () => {
  it('every page a KPI opens is a page a login can be given', () => {
    const ids = new Set(MGMT_CATALOG.map((p) => p.id));
    expect(KPI_ONLY_PAGES.filter((x) => x !== KPI_ONLY_FLAG && !ids.has(x))).toEqual([]);
    expect(KPI_ONLY_PAGES.every((x) => /^[a-z][a-z0-9]{1,19}$/.test(x))).toBe(true);
  });
});
