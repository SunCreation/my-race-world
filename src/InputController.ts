export interface InputState {
  throttle: number; // -1 (reverse) .. 1 (forward)
  steer: number; // -1 (left) .. 1 (right)
  handbrake: boolean;
}

const HANDLED_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

export class InputController {
  private keys = new Set<string>();
  private gamepadIndex: number | null = null;

  constructor() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (HANDLED_CODES.has(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (HANDLED_CODES.has(e.code)) e.preventDefault();
    });
    window.addEventListener('gamepadconnected', (e) => {
      this.gamepadIndex = e.gamepad.index;
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.gamepadIndex === e.gamepad.index) this.gamepadIndex = null;
    });
  }

  getState(): InputState {
    const keyThrottle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keySteer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const keyHandbrake = this.keys.has('Space');

    let throttle = keyThrottle;
    let steer = keySteer;
    let handbrake = keyHandbrake;

    const pad = this.getGamepad();
    if (pad) {
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      const padThrottle = rt - lt;
      const padSteer = pad.axes[0] ?? 0;
      const padHandbrake = pad.buttons[2]?.pressed ?? false;

      if (Math.abs(padThrottle) > 0.05) throttle = padThrottle;
      if (Math.abs(padSteer) > 0.08) steer = padSteer;
      if (padHandbrake) handbrake = true;
    }

    return {
      throttle: clamp(throttle, -1, 1),
      steer: clamp(steer, -1, 1),
      handbrake,
    };
  }

  private getGamepad(): Gamepad | null {
    if (this.gamepadIndex === null) return null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    return pads[this.gamepadIndex] ?? null;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
