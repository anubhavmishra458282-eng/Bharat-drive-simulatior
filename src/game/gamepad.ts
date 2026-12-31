// Standard Web Gamepad API polling helper with deadzone & rising-edge button detection

export interface GamepadInputState {
  connected: boolean;
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1
  clutch: number; // 0..1
  horn: boolean;
  gearUpPressed: boolean;
  gearDownPressed: boolean;
  handbrakePressed: boolean;
  cameraPressed: boolean;
  headlightsPressed: boolean;
  leftIndPressed: boolean;
  rightIndPressed: boolean;
}

const DEADZONE = 0.12;

function applyDeadzone(value: number): number {
  if (Math.abs(value) < DEADZONE) return 0;
  const sign = value < 0 ? -1 : 1;
  return sign * Math.min(1, (Math.abs(value) - DEADZONE) / (1 - DEADZONE));
}

export class GamepadPoller {
  private prev = new Map<number, boolean[]>();
  private state: GamepadInputState = {
    connected: false,
    throttle: 0,
    brake: 0,
    steer: 0,
    clutch: 0,
    horn: false,
    gearUpPressed: false,
    gearDownPressed: false,
    handbrakePressed: false,
    cameraPressed: false,
    headlightsPressed: false,
    leftIndPressed: false,
    rightIndPressed: false,
  };

  public poll(): GamepadInputState {
    const s = this.state;
    s.connected = false;
    s.throttle = 0;
    s.brake = 0;
    s.steer = 0;
    s.clutch = 0;
    s.horn = false;
    s.gearUpPressed = false;
    s.gearDownPressed = false;
    s.handbrakePressed = false;
    s.cameraPressed = false;
    s.headlightsPressed = false;
    s.leftIndPressed = false;
    s.rightIndPressed = false;

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return s;
    }

    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        if (pads[i]?.connected) {
          pad = pads[i];
          break;
        }
      }
    } catch {
      return s;
    }

    if (!pad) return s;
    s.connected = true;

    const btn = (idx: number) => pad!.buttons[idx]?.pressed ?? false;
    const btnVal = (idx: number) => pad!.buttons[idx]?.value ?? 0;
    let prevBtns = this.prev.get(pad.index);
    if (!prevBtns) {
      prevBtns = [];
      this.prev.set(pad.index, prevBtns);
    }
    const rising = (idx: number) => btn(idx) && !prevBtns![idx];

    s.steer = applyDeadzone(pad.axes[0] ?? 0);
    s.throttle = btnVal(7); // RT analog throttle
    s.brake = btnVal(6); // LT analog brake
    s.clutch = btn(4) ? 1 : 0; // LB (hold for clutch)
    s.horn = btn(10) || btn(11); // L3 / R3

    // Edge-triggered actions
    s.gearUpPressed = rising(0) || rising(5); // A or RB
    s.gearDownPressed = rising(2); // X
    s.handbrakePressed = rising(1); // B
    s.cameraPressed = rising(3); // Y
    s.headlightsPressed = rising(12); // D-Pad Up
    s.leftIndPressed = rising(14); // D-Pad Left
    s.rightIndPressed = rising(15); // D-Pad Right

    // Save button snapshot
    const len = pad.buttons.length;
    if (prevBtns.length !== len) prevBtns.length = len;
    for (let i = 0; i < len; i++) prevBtns[i] = pad.buttons[i]?.pressed ?? false;

    return s;
  }
}
