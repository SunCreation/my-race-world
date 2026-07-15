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

export interface AIState {
  hint: number;
  mistakeTimer: number;
  mistakeBias: number;
}

export function createAIState(startHint = 0): AIState {
  return { hint: startHint, mistakeTimer: 0, mistakeBias: 0 };
}

/** Advances one AI car by dt: path-follow steering, difficulty-scaled speed/precision, and track collision. */
export function stepAI(car: Car, track: Track, state: AIState, difficulty: Difficulty, dt: number): TrackHit {
  const params = DIFFICULTY_PARAMS[difficulty];
  car.maxSpeedFactor = params.maxSpeedFactor;

  const preHit = track.queryAndResolve(car.group.position, car.halfWidth, state.hint);
  const n = track.points.length;
  const lookIdx = (preHit.index + params.lookAhead) % n;
  const target = track.points[lookIdx];
  const toTarget = target.clone().sub(car.group.position);
  const desiredAngle = Math.atan2(toTarget.x, toTarget.z);
  let angleDiff = desiredAngle - car.facingYaw;
  angleDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));

  if (state.mistakeTimer > 0) {
    state.mistakeTimer -= dt;
  } else if (Math.random() < params.mistakeChancePerSecond * dt) {
    const [minD, maxD] = params.mistakeDurationRange;
    state.mistakeTimer = minD + Math.random() * (maxD - minD);
    state.mistakeBias = (Math.random() - 0.5) * 2 * params.mistakeMagnitude;
  } else {
    state.mistakeBias = 0;
  }

  const steer = THREE.MathUtils.clamp(-angleDiff * params.steerGain + state.mistakeBias, -1, 1);
  const throttle = params.baseThrottle * (1 - 0.5 * Math.min(Math.abs(angleDiff) * 1.2, 1));

  car.update(dt, { throttle, steer, handbrake: false });

  const hit = track.queryAndResolve(car.group.position, car.halfWidth, preHit.index);
  if (hit.collided) {
    car.group.position.copy(hit.position);
    car.speed *= 0.55;
  }
  car.group.position.y = hit.groundY;
  state.hint = hit.index;

  return hit;
}
