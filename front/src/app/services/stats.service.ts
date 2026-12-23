import { Injectable, NgZone, inject } from '@angular/core';
import { environment } from '../../environments/environment';

/** Categories accepted by the backend (StatRules.java): keep them in sync. */
export type StatCategory = 'visit' | 'scene' | 'action' | 'referrer' | 'device' | 'duration';

/**
 * Anonymous audience measurement, sent to our own backend only.
 *
 * Nothing is written on the visitor's device (no cookie, no storage) and no identifier is sent:
 * each event just says "one more visit did this today" (entered a house, downloaded the CV...).
 * An event is sent at most once per page load, so every counter reads as a number of visits.
 * Visitors who turned on "Do Not Track" or "Global Privacy Control" are not measured at all.
 */
@Injectable({
  providedIn: 'root',
})
export class StatsService {
  /** Seconds of visible time on the site that are worth counting. */
  private static readonly DURATION_STEPS: readonly [number, string][] = [
    [30, 'stayed_30s'],
    [120, 'stayed_2min'],
    [600, 'stayed_10min'],
  ];
  private static readonly TICK_SECONDS = 5;

  private readonly zone = inject(NgZone);
  private readonly url = `${environment.apiUrl}/stats/events`;
  private readonly sent = new Set<string>();
  private readonly enabled = StatsService.visitorAllowsMeasurement();
  private visitStarted = false;

  /** Call once when the game starts: counts the visit, the kind of device and where it comes from. */
  startVisit(): void {
    if (this.visitStarted || !this.enabled) {
      return;
    }
    this.visitStarted = true;
    this.track('visit', 'all');
    this.track('device', StatsService.device());
    this.track('referrer', StatsService.referrer());
    this.watchTimeSpent();
  }

  /** Counts that this visit did something. Calling it again with the same values does nothing. */
  track(category: StatCategory, name: string): void {
    if (!this.enabled) {
      return;
    }
    const cleanName = name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60);
    const key = `${category}|${cleanName}`;
    if (!cleanName || this.sent.has(key)) {
      return;
    }
    this.sent.add(key);
    try {
      // keepalive: the request survives the page being closed; omit: no cookie travels with it
      fetch(this.url, {
        method: 'POST',
        keepalive: true,
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, name: cleanName }),
      }).catch(() => undefined);
    } catch {
      // statistics must never break the site
    }
  }

  /** Only the time the page is actually visible counts, by steps: no exact duration is sent. */
  private watchTimeSpent(): void {
    let visibleSeconds = 0;
    let nextStep = 0;
    this.zone.runOutsideAngular(() => {
      const timer = setInterval(() => {
        if (document.visibilityState !== 'visible') {
          return;
        }
        visibleSeconds += StatsService.TICK_SECONDS;
        while (nextStep < StatsService.DURATION_STEPS.length && visibleSeconds >= StatsService.DURATION_STEPS[nextStep][0]) {
          this.track('duration', StatsService.DURATION_STEPS[nextStep][1]);
          nextStep++;
        }
        if (nextStep >= StatsService.DURATION_STEPS.length) {
          clearInterval(timer);
        }
      }, StatsService.TICK_SECONDS * 1000);
    });
  }

  private static visitorAllowsMeasurement(): boolean {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    return nav.doNotTrack !== '1' && nav.globalPrivacyControl !== true;
  }

  private static device(): string {
    return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop';
  }

  /** Site the visitor comes from (domain only, never the full address), or "direct". */
  private static referrer(): string {
    try {
      const host = new URL(document.referrer).hostname.replace(/^www\./, '');
      return host && host !== location.hostname.replace(/^www\./, '') ? host : 'direct';
    } catch {
      return 'direct';
    }
  }
}
