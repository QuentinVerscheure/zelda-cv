import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from './stats.service';

describe('StatsService (anonymous audience measurement)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  const sentEvents = () =>
    fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));

  const setNavigator = (property: string, value: unknown) =>
    Object.defineProperty(navigator, property, { value, configurable: true });

  const setReferrer = (value: string) =>
    Object.defineProperty(document, 'referrer', { value, configurable: true });

  beforeEach(() => {
    fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetchMock);
    setNavigator('doNotTrack', null);
    setNavigator('globalPrivacyControl', undefined);
    setReferrer('');
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sends an event to our own backend, without cookie nor identifier', () => {
    TestBed.inject(StatsService).track('scene', 'sceneCV');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/stats\/events$/);
    expect(init.credentials).toBe('omit');
    expect(JSON.parse(init.body as string)).toEqual({ category: 'scene', name: 'sceneCV' });
  });

  it('counts the same thing only once per page load', () => {
    const service = TestBed.inject(StatsService);
    service.track('scene', 'sceneCV');
    service.track('scene', 'sceneCV');
    service.track('action', 'sceneCV');

    expect(sentEvents()).toEqual([
      { category: 'scene', name: 'sceneCV' },
      { category: 'action', name: 'sceneCV' },
    ]);
  });

  it('only sends names the backend accepts', () => {
    const service = TestBed.inject(StatsService);
    service.track('referrer', 'exämple.com/some path?x=1');
    service.track('scene', 'x'.repeat(100));
    service.track('scene', '');

    const names = sentEvents().map((event) => event.name);
    expect(names).toHaveLength(2);
    names.forEach((name) => expect(name).toMatch(/^[A-Za-z0-9._-]{1,60}$/));
  });

  it('a visit reports itself, the device and the site it comes from (domain only)', () => {
    setReferrer('https://www.linkedin.com/feed/update/123?secret=1');
    const service = TestBed.inject(StatsService);
    service.startVisit();
    service.startVisit();

    expect(sentEvents()).toEqual([
      { category: 'visit', name: 'all' },
      { category: 'device', name: 'desktop' },
      { category: 'referrer', name: 'linkedin.com' },
    ]);
  });

  it('a visit without referrer, or coming from the site itself, is "direct"', () => {
    setReferrer(location.href);
    TestBed.inject(StatsService).startVisit();

    expect(sentEvents()).toContainEqual({ category: 'referrer', name: 'direct' });
  });

  it('measures nothing for visitors with Do Not Track or Global Privacy Control', () => {
    setNavigator('doNotTrack', '1');
    const service = TestBed.inject(StatsService);
    service.startVisit();
    service.track('scene', 'sceneCV');

    setNavigator('doNotTrack', null);
    setNavigator('globalPrivacyControl', true);
    TestBed.resetTestingModule();
    TestBed.inject(StatsService).startVisit();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports the time spent by steps, counting only the time the page is visible', () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    TestBed.inject(StatsService).startVisit();
    const durations = () => sentEvents().filter((event) => event.category === 'duration').map((event) => event.name);

    vi.advanceTimersByTime(25_000);
    expect(durations()).toEqual([]);

    visibility.mockReturnValue('hidden');
    vi.advanceTimersByTime(600_000);
    expect(durations()).toEqual([]);

    visibility.mockReturnValue('visible');
    vi.advanceTimersByTime(5_000);
    expect(durations()).toEqual(['stayed_30s']);

    vi.advanceTimersByTime(600_000);
    expect(durations()).toEqual(['stayed_30s', 'stayed_2min', 'stayed_10min']);
    visibility.mockRestore();
  });

  it('never breaks the site when the request fails', () => {
    fetchMock.mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => TestBed.inject(StatsService).track('scene', 'sceneCV')).not.toThrow();
  });
});
