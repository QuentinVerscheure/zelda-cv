import { Injectable } from '@angular/core';
import * as Phaser from 'phaser';

const WALKS = ['walkingRight', 'walkingLeft', 'walkingTop', 'walkingDown'] as const;
type Walk = (typeof WALKS)[number];

@Injectable({
  providedIn: 'root',
})
export class MovementService {
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;
  private keys: {
    Z: Phaser.Input.Keyboard.Key | null;
    Q: Phaser.Input.Keyboard.Key | null;
    S: Phaser.Input.Keyboard.Key | null;
    D: Phaser.Input.Keyboard.Key | null;
  } = { Z: null, Q: null, S: null, D: null };

  //coordinates of mouse click for pointer movement
  private targetX: number | null = null;
  private targetY: number | null = null;
  private mousePointerDown: boolean = false;

  //speed of character movement
  private speed = 80;
  // multiplier of the speed for the current scene (the real world map is walked faster)
  private speedFactor = 1;

  private direction: string = '';
  private isMoving: boolean = false;

  // when true, the player stays still until every direction key and the pointer are released
  private waitingForInputRelease: boolean = false;

  /**
   * Initialize the keyboard input
   * the game isn't qwerty friendly
   *
   * Called by every scene on creation, so it also starts the scene with a clean movement state.
   * This service is a singleton shared by all scenes: without this reset, the movement of the
   * previous scene (held key, mouse target) would carry over. The player then stays still,
   * keeping its spawn frame, until every direction key and the pointer are released. This
   * prevents walking straight back into the exit when the arrival point is right next to it
   * (e.g. the guest book stairs).
   * A one-way level design (entering and leaving a room in the same direction, so the exit is
   * always behind the player) would avoid the issue too, but every map and hitbox would need
   * to be reworked: this guard covers all scenes, including future ones.
   */
  initializeInput(
    scene: Phaser.Scene,
    player: Phaser.Physics.Arcade.Sprite,
    scaleOfTheGame: number
  ) {
    const input = scene.input;
    if (input.keyboard) {
      this.cursors = input.keyboard.createCursorKeys();
    }

    this.speedFactor = 1;
    this.resetMovementState(player);

    //register pointer events for mouse clic movement
    this.registerPointerAndUpdateEvents(scene, player, scaleOfTheGame);
  }

  /** Stops the player where it stands and forgets the pending moves (after a teleport). */
  stopMovement(player: Phaser.Physics.Arcade.Sprite) {
    this.resetMovementState(player);
  }

  /**
   * Speed multiplier of the scene being created. Call it after initializeInput(), which resets it
   * to 1 so the other scenes keep the normal speed.
   */
  setSpeedFactor(factor: number) {
    this.speedFactor = factor;
  }

  /**
   * Key of a walking animation for a player texture. Each version of Link (light / dark theme) has
   * its own animations, built from its own texture, so a sprite always animates with the images
   * it was created with.
   */
  static walkAnimationKey(textureKey: string, walk: Walk): string {
    return `${textureKey}:${walk}`;
  }

  /**
   * Create the animation for the players' movements, for the given player texture.
   */
  initializeMoveAnimation(
    anims: Phaser.Animations.AnimationManager,
    textureKey: string
  ) {
    WALKS.forEach((walk) => {
      const key = MovementService.walkAnimationKey(textureKey, walk);
      if (!anims.exists(key)) {
        anims.create({
          key,
          frames: anims.generateFrameNames(textureKey, {
            prefix: `${walk}/frame`,
            start: 1,
            end: 2,
            zeroPad: 4,
          }),
          frameRate: 4,
          repeat: -1,
        });
      }
    });
  }

  /**
   * Do the action associate to a specific input
   */
  movePlayer(
    player: Phaser.Physics.Arcade.Sprite,
    scaleOfTheGame: number,
    scene: Phaser.Scene
  ) {
    // disable the movement if the player is editing a comment
    if (scene && (scene as any).isEditingComment) {
      player.setVelocity(0, 0);
      player.stop();
      return;
    }

    // after arriving in a scene, ignore the key/pointer still held from the previous scene
    if (this.waitingForInputRelease) {
      const inputStillHeld =
        scene.input.activePointer.isDown ||
        !!(
          this.cursors?.up.isDown ||
          this.cursors?.down.isDown ||
          this.cursors?.left.isDown ||
          this.cursors?.right.isDown
        );
      if (inputStillHeld) {
        player.setVelocity(0, 0);
        return;
      }
      this.waitingForInputRelease = false;
    }

    // Keyboard input
    if (!this.mousePointerDown) {
      
      if (this.cursors?.up.isDown) {
        player.setVelocityY(-this.speed * this.speedFactor * scaleOfTheGame);
        this.isMoving = true;
        this.direction = 'top';
      } else if (this.cursors?.down.isDown) {
        player.setVelocityY(this.speed * this.speedFactor * scaleOfTheGame);
        this.isMoving = true;
        this.direction = 'down';
      } else {
        player.setVelocityY(0);
        this.isMoving = false;
      }
      if (this.cursors?.left.isDown) {
        player.setVelocityX(-this.speed * this.speedFactor * scaleOfTheGame);
        this.isMoving = true;
        this.direction = 'left';
      } else if (this.cursors?.right.isDown) {
        player.setVelocityX(this.speed * this.speedFactor * scaleOfTheGame);
        this.isMoving = true;
        this.direction = 'right';
      } else {
        player.setVelocityX(0);
      }

    }

    // Dissociate move and animation for the diagonal case and because animation need to start
    // once and not at every frame
    if (this.isMoving && this.direction === 'left') {
      this.playWalk(player, 'walkingLeft');
    } else if (this.isMoving && this.direction === 'right') {
      this.playWalk(player, 'walkingRight');
    } else if (this.isMoving && this.direction === 'top') {
      this.playWalk(player, 'walkingTop');
    } else if (this.isMoving && this.direction === 'down') {
      this.playWalk(player, 'walkingDown');
    }

    // Set a specific frame when the player stops moving
    if (!this.isMoving) {
      player.stop(); // Stop the animation
      switch (this.direction) {
        case 'right':
          player.setFrame('walkingRight/frame0001');
          break;
        case 'left':
          player.setFrame('walkingLeft/frame0001');
          break;
        case 'top':
          player.setFrame('walkingTop/frame0001');
          break;
        case 'down':
          player.setFrame('walkingDown/frame0001');
          break;
        default:
          break;
      }
    }
  }

  /**
   * Stops the player and waits for the keys/pointer to be released (see initializeInput).
   * The direction is cleared so the idle frame set in movePlayer doesn't override the
   * spawn frame chosen by the scene.
   */
  private resetMovementState(player: Phaser.Physics.Arcade.Sprite) {
    this.waitingForInputRelease = true;
    this.mousePointerDown = false;
    this.targetX = null;
    this.targetY = null;
    this.isMoving = false;
    this.direction = '';
    if (player.body) player.setVelocity(0, 0);
  }

  registerPointerAndUpdateEvents(
    scene: Phaser.Scene,
    player: Phaser.Physics.Arcade.Sprite,
    scaleOfTheGame: number
  ) {
    scene.input.on('pointerdown', () => {
      this.mousePointerDown = true;
      this.isMoving = true;
    });

    scene.input.on('pointerup', () => {
      this.mousePointerDown = false;
      this.isMoving = false;
      this.targetX = null;
      this.targetY = null;
      if (player.body) player.setVelocity(0, 0);
    });

    scene.events.on('update', () => {
      if (this.mousePointerDown && scene.input.activePointer.isDown) {
        const pointer = scene.input.activePointer;
        const worldPoint = scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
        this.targetX = worldPoint.x;
        this.targetY = worldPoint.y;
      }

      if (
        this.targetX !== null &&
        this.targetY !== null &&
        scene.input.activePointer.isDown
      ) {
        const dx = this.targetX - player.x;
        const dy = this.targetY - player.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > 2) {
          const angle = Math.atan2(dy, dx);
          const vx = Math.cos(angle) * this.speed * this.speedFactor * scaleOfTheGame;
          const vy = Math.sin(angle) * this.speed * this.speedFactor * scaleOfTheGame;
          if (player.body) player.setVelocity(vx, vy);
          this.isMoving = true;

          // Animation logic for pointer movement
          if (player.anims) {
            if (vy < 0 && Math.abs(vy) > Math.abs(vx)) {
              this.direction = 'top';
              this.playWalk(player, 'walkingTop');
            } else if (vx > 0 && Math.abs(vx) > Math.abs(vy)) {
              this.direction = 'right';
              this.playWalk(player, 'walkingRight');
            } else if (vy > 0 && Math.abs(vy) > Math.abs(vx)) {
              this.direction = 'down';
              this.playWalk(player, 'walkingDown');
            } else {
              this.direction = 'left';
              this.playWalk(player, 'walkingLeft');
            }
          }
        } else {
          // Arrived at the target: stop cleanly instead of jittering
          // around it with stale velocity from the previous frame.
          if (player.body) player.setVelocity(0, 0);
          this.isMoving = false;
        }
      }
    });
  }

  private playWalk(sprite: Phaser.GameObjects.Sprite, walk: Walk) {
    sprite.play(MovementService.walkAnimationKey(sprite.texture.key, walk), true);
  }

  /**
   * Move and animate another player (from WebSocket)
   */
  moveOtherPlayer(
    sprite: Phaser.Physics.Arcade.Sprite,
    playerDTO: { x: number; y: number },
    oldX?: number,
    oldY?: number,
    scene?: Phaser.Scene
  ) {
    // Animation direction based on position change
    if (oldX !== undefined && oldY !== undefined) {
      const dx = playerDTO.x - oldX;
      const dy = playerDTO.y - oldY;
      if (dx === 0 && dy === 0) {
        // Immobile : stop animation
        sprite.stop();
      } else if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 0) this.playWalk(sprite, 'walkingRight');
        else if (dx < 0) this.playWalk(sprite, 'walkingLeft');
      } else if (Math.abs(dy) > 0) {
        if (dy > 0) this.playWalk(sprite, 'walkingDown');
        else if (dy < 0) this.playWalk(sprite, 'walkingTop');
      }
    }
    // Smoothly move the sprite to the new position
    if (scene && (sprite.x !== playerDTO.x || sprite.y !== playerDTO.y)) {
      scene.tweens.add({
        targets: sprite,
        x: playerDTO.x,
        y: playerDTO.y,
        duration: 180, // slightly less than the send interval (200ms)
        ease: 'Linear',
      });
    }
  }

  disableMovementKeys() {
    if (this.keys) {
      Object.values(this.keys).forEach((key) => key?.reset());
      Object.values(this.keys).forEach((key) => key && (key.enabled = false));
    }
    if (this.cursors) {
      Object.values(this.cursors).forEach(
        (key) => key && (key.enabled = false)
      );
    }
  }

  enableMovementKeys() {
    if (this.keys) {
      Object.values(this.keys).forEach((key) => key && (key.enabled = true));
    }
    if (this.cursors) {
      Object.values(this.cursors).forEach((key) => key && (key.enabled = true));
    }
  }
}
