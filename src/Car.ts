import * as THREE from 'three';
import type { InputState } from './InputController';

const MAX_SPEED = 42; // m/s (~151 km/h)
export const MAX_SPEED_KMH = MAX_SPEED * 3.6;
const MAX_REVERSE_SPEED = -11;
const ACCELERATION = 20;
const BRAKE_DECELERATION = 34;
const ENGINE_BRAKE_DECELERATION = 9;
const WHEEL_BASE = 2.6;
const MAX_STEER_ANGLE_LOW_SPEED = 0.55;
const MAX_STEER_ANGLE_HIGH_SPEED = 0.22;
const GRIP_RATE_NORMAL = 14;
const GRIP_RATE_DRIFT = 1.1;
const DRIFT_EXTRA_DECEL = 6;

export class Car {
  readonly group = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private frontLeftWheel = new THREE.Group();
  private frontRightWheel = new THREE.Group();
  private rearLeftWheelMesh!: THREE.Mesh;
  private rearRightWheelMesh!: THREE.Mesh;
  private wheelSpin = 0;

  speed = 0; // signed, m/s along velocityYaw
  facingYaw = 0;
  velocityYaw = 0;
  isDrifting = false;
  /** Scales this car's top speed (both directions) relative to the base MAX_SPEED — used for AI difficulty. */
  maxSpeedFactor = 1;

  readonly halfWidth = 0.95;
  readonly halfLength = 2.1;

  constructor(color = 0xd23c3c) {
    this.buildMesh(color);
    this.group.add(this.bodyGroup);
  }

  setStart(position: THREE.Vector3, yaw: number): void {
    this.group.position.copy(position);
    this.facingYaw = yaw;
    this.velocityYaw = yaw;
    this.speed = 0;
    this.group.rotation.y = yaw;
  }

  update(dt: number, input: InputState): void {
    const throttleInput = input.throttle;
    const movingForward = this.speed >= 0;

    if (throttleInput > 0.05) {
      if (movingForward) {
        this.speed += ACCELERATION * throttleInput * dt;
      } else {
        this.speed += BRAKE_DECELERATION * throttleInput * dt;
      }
    } else if (throttleInput < -0.05) {
      if (movingForward) {
        this.speed += BRAKE_DECELERATION * throttleInput * dt;
      } else {
        this.speed += ACCELERATION * throttleInput * dt;
      }
    } else {
      const decel = Math.min(Math.abs(this.speed), ENGINE_BRAKE_DECELERATION * dt);
      this.speed -= Math.sign(this.speed) * decel;
    }

    this.isDrifting = input.handbrake && Math.abs(this.speed) > 4;
    if (this.isDrifting) {
      const decel = Math.min(Math.abs(this.speed), DRIFT_EXTRA_DECEL * dt);
      this.speed -= Math.sign(this.speed) * decel;
    }

    this.speed = THREE.MathUtils.clamp(
      this.speed,
      MAX_REVERSE_SPEED * this.maxSpeedFactor,
      MAX_SPEED * this.maxSpeedFactor
    );

    const speedFactor = Math.min(Math.abs(this.speed) / (MAX_SPEED * this.maxSpeedFactor), 1);
    const maxSteerAngle = THREE.MathUtils.lerp(
      MAX_STEER_ANGLE_LOW_SPEED,
      MAX_STEER_ANGLE_HIGH_SPEED,
      speedFactor
    );
    const steerAngle = -input.steer * maxSteerAngle;

    const reverseFactor = this.speed < 0 ? -1 : 1;
    const yawRate = (this.speed / WHEEL_BASE) * Math.tan(steerAngle) * reverseFactor * 0.6;
    this.facingYaw += yawRate * dt;

    const gripRate = this.isDrifting ? GRIP_RATE_DRIFT : GRIP_RATE_NORMAL;
    this.velocityYaw = approachAngle(this.velocityYaw, this.facingYaw, gripRate * dt);

    const forward = new THREE.Vector3(Math.sin(this.velocityYaw), 0, Math.cos(this.velocityYaw));
    this.group.position.addScaledVector(forward, this.speed * dt);
    this.group.rotation.y = this.facingYaw;

    this.updateWheels(dt, steerAngle);
  }

  private updateWheels(dt: number, steerAngle: number): void {
    this.frontLeftWheel.rotation.y = steerAngle;
    this.frontRightWheel.rotation.y = steerAngle;
    this.wheelSpin += (this.speed / 0.32) * dt;
    this.frontLeftWheel.children[0].rotation.x = this.wheelSpin;
    this.frontRightWheel.children[0].rotation.x = this.wheelSpin;
    this.rearLeftWheelMesh.rotation.x = this.wheelSpin;
    this.rearRightWheelMesh.rotation.x = this.wheelSpin;
  }

  get speedKmh(): number {
    return Math.abs(this.speed) * 3.6;
  }

  /** This car's current top speed in m/s (forward), accounting for maxSpeedFactor. */
  get maxSpeedMps(): number {
    return MAX_SPEED * this.maxSpeedFactor;
  }

  private buildMesh(color: number): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.5 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1c2b33, metalness: 0.2, roughness: 0.15 });
    const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff6c8, emissive: 0xfff6c8, emissiveIntensity: 0.8 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0x990000, emissive: 0x660000, emissiveIntensity: 0.6 });

    // lower chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 4.0), bodyMat);
    chassis.position.y = 0.5;
    chassis.castShadow = true;

    // cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.5, 2.0), bodyMat);
    cabin.position.set(0, 0.95, -0.15);
    cabin.castShadow = true;

    // windshield/windows band
    const windows = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.32, 2.05), glassMat);
    windows.position.set(0, 0.98, -0.15);

    // front and rear bumpers
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.3, 0.35), darkMat);
    frontBumper.position.set(0, 0.35, 2.0);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.3, 0.35), darkMat);
    rearBumper.position.set(0, 0.35, -2.0);

    // headlights
    const headGeo = new THREE.BoxGeometry(0.28, 0.14, 0.06);
    const headL = new THREE.Mesh(headGeo, lightMat);
    headL.position.set(-0.6, 0.55, 2.18);
    const headR = new THREE.Mesh(headGeo, lightMat);
    headR.position.set(0.6, 0.55, 2.18);

    // taillights
    const tailGeo = new THREE.BoxGeometry(0.32, 0.16, 0.06);
    const tailL = new THREE.Mesh(tailGeo, tailMat);
    tailL.position.set(-0.6, 0.55, -2.18);
    const tailR = new THREE.Mesh(tailGeo, tailMat);
    tailR.position.set(0.6, 0.55, -2.18);

    this.bodyGroup.add(chassis, cabin, windows, frontBumper, rearBumper, headL, headR, tailL, tailR);

    // wheels
    const wheelRadius = 0.32;
    const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.28, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });

    const makeWheelMesh = () => {
      const m = new THREE.Mesh(wheelGeo, wheelMat);
      m.castShadow = true;
      return m;
    };

    this.frontLeftWheel = new THREE.Group();
    this.frontLeftWheel.position.set(-0.85, 0.32, 1.35);
    this.frontLeftWheel.add(makeWheelMesh());

    this.frontRightWheel = new THREE.Group();
    this.frontRightWheel.position.set(0.85, 0.32, 1.35);
    this.frontRightWheel.add(makeWheelMesh());

    this.rearLeftWheelMesh = makeWheelMesh();
    this.rearLeftWheelMesh.position.set(-0.85, 0.32, -1.35);

    this.rearRightWheelMesh = makeWheelMesh();
    this.rearRightWheelMesh.position.set(0.85, 0.32, -1.35);

    this.bodyGroup.add(this.frontLeftWheel, this.frontRightWheel, this.rearLeftWheelMesh, this.rearRightWheelMesh);
  }
}

function approachAngle(current: number, target: number, maxDelta: number): number {
  let diff = target - current;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const clamped = THREE.MathUtils.clamp(diff, -maxDelta, maxDelta);
  return current + clamped;
}
