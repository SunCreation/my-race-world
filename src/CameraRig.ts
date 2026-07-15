import * as THREE from 'three';

const OFFSET = new THREE.Vector3(0, 4.2, -8.5);
const LOOK_OFFSET = new THREE.Vector3(0, 1.2, 3);
const POSITION_SMOOTH = 4.5;
const LOOK_SMOOTH = 6;

export class CameraRig {
  private currentLookAt = new THREE.Vector3();
  private initialized = false;

  constructor(private camera: THREE.PerspectiveCamera) {}

  snapTo(target: THREE.Object3D): void {
    const desired = OFFSET.clone().applyQuaternion(target.quaternion).add(target.position);
    this.camera.position.copy(desired);
    this.currentLookAt = LOOK_OFFSET.clone().applyQuaternion(target.quaternion).add(target.position);
    this.camera.lookAt(this.currentLookAt);
    this.initialized = true;
  }

  update(dt: number, target: THREE.Object3D): void {
    if (!this.initialized) {
      this.snapTo(target);
      return;
    }

    const desiredPos = OFFSET.clone().applyQuaternion(target.quaternion).add(target.position);
    const posT = 1 - Math.exp(-POSITION_SMOOTH * dt);
    this.camera.position.lerp(desiredPos, posT);

    const desiredLook = LOOK_OFFSET.clone().applyQuaternion(target.quaternion).add(target.position);
    const lookT = 1 - Math.exp(-LOOK_SMOOTH * dt);
    this.currentLookAt.lerp(desiredLook, lookT);
    this.camera.lookAt(this.currentLookAt);
  }
}
