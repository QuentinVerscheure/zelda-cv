import { Injectable, inject } from '@angular/core';
import { AchievementStorageService } from './achievement-storage.service';
import { Achievement } from '../models/achievement.model';
import { StatsService } from './stats.service';

@Injectable({
  providedIn: 'root',
})
export class AchievementService {
  /** Quests that are an action of the visitor (the others are just "entered a house", counted as scenes). */
  private static readonly TRACKED_ACTIONS: readonly (keyof Achievement)[] = [
    'cvDownload',
    'linkClick',
    'phoneContact',
    'guestBookComment',
  ];

  private readonly statsService = inject(StatsService);

  constructor(private achievementStorageService: AchievementStorageService) {}

  /**
   * Merge one or more achievements with the stored ones,
   * keeping all fields that are true (prioritizing true values).
   * @param achievements Achievement or array of Achievement to merge
   * @returns The merged Achievement object
   */
  mergeAchievementsAndSave(...achievements: Achievement[]): Achievement {
    const stored =
      this.achievementStorageService.getAchievements() || ({} as Achievement);
    const merged: Achievement = { ...stored };

    achievements.forEach((ach) => {
      Object.keys(ach).forEach((key) => {
        const k = key as keyof Achievement;
        if (ach[k]) {
          merged[k] = true;
          if (AchievementService.TRACKED_ACTIONS.includes(k)) {
            this.statsService.track('action', k);
          }
        }
      });
    });

    this.achievementStorageService.setAchievements(merged);
    return merged;
  }

  singletonInitializeAchievements(): void {
    if (!this.achievementStorageService.getAchievements()) {
      this.achievementStorageService.setAchievements({
        cv: false,
        cvDownload: false,
        portfolio: false,
        link: false,
        linkClick: false,
        phone: false,
        phoneContact: false,
        guestBook: false,
        guestBookComment: false,
        achievementVarious: false,
        achievementCredit: false,
      });
    }
  }
}
