import * as THREE from 'three';
import type { Car } from './Car';
import type { Track, TrackHit } from './Track';

export type Difficulty = 'easy' | 'normal' | 'hard';

interface DifficultyParams {
  maxSpeedFactor: number;
  steerGain: number;
  lookAhead: number;
  baseThrottle: number;
  mistakeChancePerSecond: number;
  mistakeDurationRange: [number, number];
  mistakeMagnitude: number;
}

export const DIFFICULTY_PARAMS: Record<Difficulty, DifficultyParams> = {
  easy: {
    maxSpeedFactor: 0.68,
    steerGain: 1.3,
    lookAhead: 10,
    baseThrottle: 0.72,
    mistakeChancePerSecond: 0.25,
    mistakeDurationRange: [0.4, 0.9],
    mistakeMagnitude: 0.45,
  },
  normal: {
    maxSpeedFactor: 0.85,
    steerGain: 1.55,
    lookAhead: 12,
    baseThrottle: 0.85,
    mistakeChancePerSecond: 0.12,
    mistakeDurationRange: [0.3, 0.6],
    mistakeMagnitude: 0.3,
  },
  hard: {
    maxSpeedFactor: 1.0,
    steerGain: 1.8,
    lookAhead: 14,
    baseThrottle: 0.95,
    mistakeChancePerSecond: 0.04,
    mistakeDurationRange: [0.2, 0.4],
    mistakeMagnitude: 0.18,
  },
};

/** Per-car variation layered on top of the shared difficulty params so AI racers don't move in lockstep. */
export interface AIPersonality {
  throttleMultiplier: number;
  steerGainMultiplier: number;
  lookAheadOffset: number;
  lateralBias: number;
  mistakeChanceMultiplier: number;
}

export function createAIPersonality(): AIPersonality {
  return {
    throttleMultiplier: 0.9 + Math.random() * 0.15,
    steerGainMultiplier: 0.85 + Math.random() * 0.3,
    lookAheadOffset: Math.round((Math.random() - 0.5) * 6),
    lateralBias: (Math.random() - 0.5) * 4,
    mistakeChanceMultiplier: 0.5 + Math.random() * 1.2,
  };
}

export interface AIState {
  hint: number;
  mistakeTimer: number;
  mistakeBias: number;
}

export function createAIState(startHint = 0): AIState {
  return { hint: startHint, mistakeTimer: 0, mistakeBias: 0 };
}

export const OFFROAD_DRAG_DECEL = 36; // m/s^2 used to bleed speed down to the off-road cap
const OFFROAD_SPEED_FACTOR = 0.4; // fraction of the car's top speed allowed while off the road

/** While off-road, bleeds speed down to (and holds at) a fraction of the car's top speed — never a hard stop. */
export function applyOffRoadSpeedCap(car: Car, dt: number): void {
  const cap = car.maxSpeedMps * OFFROAD_SPEED_FACTOR;
  if (Math.abs(car.speed) > cap) {
    const reduced = Math.max(cap, Math.abs(car.speed) - OFFROAD_DRAG_DECEL * dt);
    car.speed = Math.sign(car.speed) * reduced;
  }
}

/** Advances one AI car by dt: path-follow steering, difficulty/personality-scaled driving, and track collision. */
export function stepAI(
  car: Car,
  track: Track,
  state: AIState,
  difficulty: Difficulty,
  personality: AIPersonality,
  dt: number
): TrackHit {
  const params = DIFFICULTY_PARAMS[difficulty];
  car.maxSpeedFactor = params.maxSpeedFactor;

  const preHit = track.queryAndResolve(car.group.position, car.halfWidth, state.hint);
  const n = track.points.length;
  const lookAhead = THREE.MathUtils.clamp(params.lookAhead + personality.lookAheadOffset, 6, 20);
  const lookIdx = (preHit.index + lookAhead) % n;
  const target = track.points[lookIdx].clone().addScaledVector(preHit.normal, personality.lateralBias);
  const toTarget = target.clone().sub(car.group.position);
  const desiredAngle = Math.atan2(toTarget.x, toTarget.z);
  let angleDiff = desiredAngle - car.facingYaw;
  angleDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));

  if (state.mistakeTimer > 0) {
    state.mistakeTimer -= dt;
  } else if (Math.random() < params.mistakeChancePerSecond * personality.mistakeChanceMultiplier * dt) {
    const [minD, maxD] = params.mistakeDurationRange;
    state.mistakeTimer = minD + Math.random() * (maxD - minD);
    state.mistakeBias = (Math.random() - 0.5) * 2 * params.mistakeMagnitude;
  } else {
    state.mistakeBias = 0;
  }

  const steer = THREE.MathUtils.clamp(
    -angleDiff * params.steerGain * personality.steerGainMultiplier + state.mistakeBias,
    -1,
    1
  );
  const throttle = Math.min(
    1,
    params.baseThrottle * personality.throttleMultiplier * (1 - 0.5 * Math.min(Math.abs(angleDiff) * 1.2, 1))
  );

  car.update(dt, { throttle, steer, handbrake: false });

  const hit = track.queryAndResolve(car.group.position, car.halfWidth, preHit.index);
  if (hit.collided) applyOffRoadSpeedCap(car, dt);
  car.group.position.y = hit.groundY;
  state.hint = hit.index;

  return hit;
}
