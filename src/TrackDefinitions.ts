import * as THREE from 'three';

export interface TrackDefinition {
  id: string;
  name: string;
  controlPoints: THREE.Vector3[];
  roadHalfWidth?: number;
}

function ovalControlPoints(): THREE.Vector3[] {
  const rx = 90;
  const rz = 55;
  const count = 28;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.sin(a) * rx, 0, Math.cos(a) * rz));
  }
  return pts;
}

/** A radially-wobbled loop: alternating tighter/wider curvature reads as a chain of S-bends. */
function sCurveControlPoints(): THREE.Vector3[] {
  const baseR = 72;
  const wobble = 0.32;
  const freq = 5;
  const count = 56;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = baseR * (1 + wobble * Math.sin(freq * a));
    pts.push(new THREE.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r * 0.85));
  }
  return pts;
}

/** Gentle horizontal wobble combined with rolling elevation for a hill-climb feel. */
function mountainControlPoints(): THREE.Vector3[] {
  const baseR = 62;
  const wobble = 0.22;
  const freq = 4;
  const hillAmplitude = 9;
  const hillFreq = 3;
  const count = 60;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = baseR * (1 + wobble * Math.sin(freq * a));
    const y = hillAmplitude * Math.sin(hillFreq * a + 0.6) + hillAmplitude * 0.4 * Math.sin(hillFreq * 2 * a);
    pts.push(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r));
  }
  return pts;
}

export const TRACKS: TrackDefinition[] = [
  { id: 'oval', name: '오벌 트랙', controlPoints: ovalControlPoints(), roadHalfWidth: 8 },
  { id: 'scurve', name: 'S자 코스', controlPoints: sCurveControlPoints(), roadHalfWidth: 7.5 },
  { id: 'mountain', name: '산악 지형', controlPoints: mountainControlPoints(), roadHalfWidth: 6.5 },
];
