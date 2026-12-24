import { Injectable } from '@angular/core';

const BACKGROUND = 0x1c1c28;
const FRAME = 0xf0f0e8;
const BAR = 0x5ec26a;

/**
 * Loading screen of a scene: a progress bar driven by the Phaser loader, shown while the files of
 * preload() are downloaded and removed when the scene is created.
 */
@Injectable({
  providedIn: 'root',
})
export class LoadingScreenService {
  /** Call it first in preload(): the files queued afterwards make the bar move. */
  show(scene: Phaser.Scene, label = 'Chargement') {
    const { width, height } = scene.scale;
    const barWidth = Math.min(320, Math.round(width * 0.7));
    const barHeight = 22;
    const x = Math.round((width - barWidth) / 2);
    const y = Math.round(height / 2);

    const background = scene.add.graphics().setScrollFactor(0).setDepth(1000);
    background.fillStyle(BACKGROUND, 1).fillRect(0, 0, width, height);
    background.lineStyle(3, FRAME, 1).strokeRect(x, y, barWidth, barHeight);

    const bar = scene.add.graphics().setScrollFactor(0).setDepth(1001);
    const style = { fontFamily: 'Pixelify_Sans', color: '#f0f0e8' };
    const title = scene.add
      .text(width / 2, y - 16, label, { ...style, fontSize: '22px' })
      .setOrigin(0.5, 1)
      .setScrollFactor(0)
      .setDepth(1001);
    const percent = scene.add
      .text(width / 2, y + barHeight + 12, '0 %', { ...style, fontSize: '16px' })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(1001);

    const onProgress = (value: number) => {
      bar.clear();
      bar.fillStyle(BAR, 1).fillRect(x + 4, y + 4, Math.round((barWidth - 8) * value), barHeight - 8);
      percent.setText(`${Math.round(value * 100)} %`);
      // drawn again: the game font may have arrived since the first drawing
      title.setText(label);
    };
    scene.load.on(Phaser.Loader.Events.PROGRESS, onProgress);

    // removed when the scene is created (the loader sends no "complete" when everything is cached)
    scene.events.once(Phaser.Scenes.Events.CREATE, () => {
      scene.load.off(Phaser.Loader.Events.PROGRESS, onProgress);
      [background, bar, title, percent].forEach((object) => object.destroy());
    });
  }
}
