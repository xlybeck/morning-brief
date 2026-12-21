import { afterEach, describe, expect, it } from 'vitest';
import { isModuleMock } from '@/lib/config';

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

describe('isModuleMock', () => {
  it('defaults news and weather to live while keeping unmigrated modules mocked when USE_MOCK_DATA=true', () => {
    process.env.USE_MOCK_DATA = 'true';
    delete process.env.LIVE_MODULES;

    expect(isModuleMock('news')).toBe(false);
    expect(isModuleMock('weather')).toBe(false);
    expect(isModuleMock('todos')).toBe(true);
    expect(isModuleMock('training')).toBe(true);
    expect(isModuleMock('workspace')).toBe(true);
    expect(isModuleMock('markets')).toBe(true);
    expect(isModuleMock('electricity')).toBe(true);
  });

  it('returns false for all modules when USE_MOCK_DATA=false', () => {
    process.env.USE_MOCK_DATA = 'false';
    delete process.env.LIVE_MODULES;

    expect(isModuleMock('news')).toBe(false);
    expect(isModuleMock('weather')).toBe(false);
    expect(isModuleMock('todos')).toBe(false);
    expect(isModuleMock('electricity')).toBe(false);
  });

  it('respects explicit LIVE_MODULES override', () => {
    process.env.USE_MOCK_DATA = 'true';
    process.env.LIVE_MODULES = 'weather,markets';

    expect(isModuleMock('weather')).toBe(false);
    expect(isModuleMock('markets')).toBe(false);
    expect(isModuleMock('news')).toBe(true);
    expect(isModuleMock('todos')).toBe(true);
  });
});
