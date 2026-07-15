import * as THREE from 'three';
import {
  applyOffRoadSpeedCap,
  createAIPersonality,
  createAIState,
  stepAI,
  type AIPersonality,
  type AIState,
  type Difficulty,
} from './AI';
import { Car, MAX_SPEED_KMH } from './Car';
import { CameraRig } from './CameraRig';
import { formatTime, HUD } from './HUD';
import { InputController } from './InputController';
import { SoundEngine } from './Sound';
import { loadBestTime, saveBestTime } from './Storage';
import { Track } from './Track';
import { TRACKS, type TrackDefinition } from './TrackDefinitions';

const TOTAL_LAPS = 5;
const AI_COUNT = 4;
const AI_COLORS = [0x3366dd, 0x33aa55, 0xff8c1a, 0x9944cc];
const DIFFICULTIES: { id: Difficulty; label: string; hint: string }[] = [
  { id: 'easy', label: '쉬움', hint: 'AI가 느리고 실수가 잦음' },
  { id: 'normal', label: '보통', hint: '균형 잡힌 AI' },
  { id: 'hard', label: '어려움', hint: 'AI가 빠르고 정교함' },
];

const canvas = document.getElementById('app') as HTMLCanvasElement;
const menuEl = document.getElementById('menu')!;
const menuTracksEl = document.getElementById('menu-tracks')!;
const difficultyMenuEl = document.getElementById('difficulty-menu')!;
const menuDifficultiesEl = document.getElementById('menu-difficulties')!;
const hudEl = document.getElementById('hud')!;
const resultsEl = document.getElementById('results')!;
const resultsListEl = document.getElementById('results-list')!;
const resultsRestartBtn = document.getElementById('results-restart')!;
const resultsMenuBtn = document.getElementById('results-menu')!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd0ff);
scene.fog = new THREE.Fog(0x8fd0ff, 90, 260);

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 500);

const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x3f6b3f, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff4e0, 1.4);
sun.position.set(60, 90, 40);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -140;
sun.shadow.camera.right = 140;
sun.shadow.camera.top = 140;
sun.shadow.camera.bottom = -140;
sun.shadow.camera.far = 300;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
scene.add(sun);

const input = new InputController();
let sound: SoundEngine | null = null;

interface RaceProgress {
  lap: number;
  previousProgress: number;
  hasLeftStart: boolean;
  finished: boolean;
  finishOrder: number | null;
  finishTime: number | null;
}

function createRaceProgress(): RaceProgress {
  return {
    lap: 1,
    previousProgress: 0,
    hasLeftStart: false,
    finished: false,
    finishOrder: null,
    finishTime: null,
  };
}

/** Returns true if a lap boundary was just crossed (including the final, race-finishing lap). */
function advanceLapProgress(rp: RaceProgress, currentProgress: number, totalLaps: number): boolean {
  if (currentProgress > 0.05) rp.hasLeftStart = true;

  if (!rp.finished && rp.hasLeftStart && rp.previousProgress > 0.85 && currentProgress < 0.15) {
    if (rp.lap >= totalLaps) {
      rp.finished = true;
    } else {
      rp.lap++;
      rp.hasLeftStart = false;
    }
    rp.previousProgress = currentProgress;
    return true;
  }

  rp.previousProgress = currentProgress;
  return false;
}

interface Participant {
  name: string;
  car: Car;
  isPlayer: boolean;
  color: string;
  progress: RaceProgress;
  playerHint?: number;
  ai?: { difficulty: Difficulty; state: AIState; personality: AIPersonality };
}

function compareParticipants(a: Participant, b: Participant): number {
  if (a.progress.finished && b.progress.finished) {
    return (a.progress.finishOrder ?? 0) - (b.progress.finishOrder ?? 0);
  }
  if (a.progress.finished !== b.progress.finished) {
    return a.progress.finished ? -1 : 1;
  }
  const da = a.progress.lap - 1 + a.progress.previousProgress;
  const db = b.progress.lap - 1 + b.progress.previousProgress;
  return db - da;
}

interface RaceState {
  trackId: string;
  definition: TrackDefinition;
  difficulty: Difficulty;
  track: Track;
  participants: Participant[]; // index 0 is always the player
  cameraRig: CameraRig;
  hud: HUD;
  bestTime: number | null;
  controlsEnabled: boolean;
  raceOver: boolean;
  lapTime: number;
  raceElapsedTime: number;
  finishCounter: number;
  playerWasColliding: boolean;
  countdownTimer: number;
}

let state: RaceState | null = null;
let selectedTrack: TrackDefinition | null = null;

function startRace(definition: TrackDefinition, difficulty: Difficulty): void {
  if (state) {
    for (const p of state.participants) scene.remove(p.car.group);
    scene.remove(state.track.group);
    window.clearInterval(state.countdownTimer);
  }

  const track = new Track(definition);
  scene.add(track.group);

  const participants: Participant[] = [];

  const playerCar = new Car(0xd23c3c);
  const playerSlot = track.getStartSlot(0);
  playerCar.setStart(playerSlot.position, playerSlot.yaw);
  scene.add(playerCar.group);
  participants.push({
    name: '플레이어',
    car: playerCar,
    isPlayer: true,
    color: '#ffd75e',
    progress: createRaceProgress(),
    playerHint: 0,
  });

  for (let i = 0; i < AI_COUNT; i++) {
    const colorHex = AI_COLORS[i];
    const car = new Car(colorHex);
    const slot = track.getStartSlot(i + 1);
    car.setStart(slot.position, slot.yaw);
    scene.add(car.group);
    participants.push({
      name: `AI ${i + 1}`,
      car,
      isPlayer: false,
      color: `#${colorHex.toString(16).padStart(6, '0')}`,
      progress: createRaceProgress(),
      ai: { difficulty, state: createAIState(0), personality: createAIPersonality() },
    });
  }

  const cameraRig = new CameraRig(camera);
  cameraRig.snapTo(playerCar.group);

  const hud = new HUD(track);
  const bestTime = loadBestTime(definition.id);
  hud.updateBest(bestTime);
  hud.updateLap(1, TOTAL_LAPS);
  hud.updateRank(1, participants.length);

  menuEl.classList.add('hidden');
  difficultyMenuEl.classList.add('hidden');
  resultsEl.classList.add('hidden');
  hudEl.classList.remove('hidden');

  const countdownSequence = ['3', '2', '1', 'GO!'];
  let countdownIndex = 0;
  hud.showCountdown(countdownSequence[0]);
  sound?.playCountdownTick();
  const countdownTimer = window.setInterval(() => {
    countdownIndex++;
    if (countdownIndex < countdownSequence.length) {
      hud.showCountdown(countdownSequence[countdownIndex]);
      if (countdownIndex === countdownSequence.length - 1) sound?.playCountdownGo();
      else sound?.playCountdownTick();
    } else {
      hud.clearCountdown();
      if (state) state.controlsEnabled = true;
      window.clearInterval(countdownTimer);
    }
  }, 800);

  state = {
    trackId: definition.id,
    definition,
    difficulty,
    track,
    participants,
    cameraRig,
    hud,
    bestTime,
    controlsEnabled: false,
    raceOver: false,
    lapTime: 0,
    raceElapsedTime: 0,
    finishCounter: 0,
    playerWasColliding: false,
    countdownTimer,
  };
}

function showResults(s: RaceState): void {
  const ranked = [...s.participants].sort(compareParticipants);
  resultsListEl.innerHTML = '';
  ranked.forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'row' + (p.isPlayer ? ' player' : '');
    const status = p.progress.finished
      ? formatTime(p.progress.finishTime ?? 0)
      : `${Math.min(p.progress.lap, TOTAL_LAPS)}/${TOTAL_LAPS} 랩 (미완주)`;
    row.innerHTML = `<span class="rank">${i + 1}위</span><span>${p.name}</span><span>${status}</span>`;
    resultsListEl.appendChild(row);
  });
  resultsEl.classList.remove('hidden');
}

for (const def of TRACKS) {
  const button = document.createElement('button');
  button.textContent = def.name;
  button.addEventListener('click', () => {
    selectedTrack = def;
    menuEl.classList.add('hidden');
    difficultyMenuEl.classList.remove('hidden');
  });
  menuTracksEl.appendChild(button);
}

for (const d of DIFFICULTIES) {
  const button = document.createElement('button');
  button.innerHTML = `${d.label}<small>${d.hint}</small>`;
  button.addEventListener('click', () => {
    if (!sound) sound = new SoundEngine();
    sound.resume();
    if (selectedTrack) startRace(selectedTrack, d.id);
  });
  menuDifficultiesEl.appendChild(button);
}

resultsRestartBtn.addEventListener('click', () => {
  if (state) startRace(state.definition, state.difficulty);
});

resultsMenuBtn.addEventListener('click', () => {
  resultsEl.classList.add('hidden');
  hudEl.classList.add('hidden');
  menuEl.classList.remove('hidden');
});

const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (state && !state.raceOver) {
    const s = state;
    const player = s.participants[0];

    const inputState =
      s.controlsEnabled && !player.progress.finished
        ? input.getState()
        : { throttle: 0, steer: 0, handbrake: false };
    player.car.update(dt, inputState);

    const playerHint = player.playerHint ?? 0;
    const hit = s.track.queryAndResolve(player.car.group.position, player.car.halfWidth, playerHint);
    if (hit.collided) {
      applyOffRoadSpeedCap(player.car, dt);
      if (!s.playerWasColliding) sound?.playCollision();
      s.playerWasColliding = true;
    } else {
      s.playerWasColliding = false;
    }
    player.car.group.position.y = hit.groundY;
    player.playerHint = hit.index;

    if (s.controlsEnabled) s.raceElapsedTime += dt;

    if (s.controlsEnabled && !player.progress.finished) {
      s.lapTime += dt;
      const completed = advanceLapProgress(player.progress, hit.progress, TOTAL_LAPS);
      if (completed) {
        if (s.bestTime === null || s.lapTime < s.bestTime) {
          s.bestTime = s.lapTime;
          saveBestTime(s.trackId, s.bestTime);
          s.hud.updateBest(s.bestTime);
        }
        s.lapTime = 0;
        if (player.progress.finished) {
          player.progress.finishOrder = s.finishCounter++;
          player.progress.finishTime = s.raceElapsedTime;
          sound?.playFinishFanfare();
        } else {
          s.hud.updateLap(Math.min(player.progress.lap, TOTAL_LAPS), TOTAL_LAPS);
          sound?.playLapChime();
        }
      }
    }

    for (let i = 1; i < s.participants.length; i++) {
      const p = s.participants[i];
      if (!p.ai || !s.controlsEnabled || p.progress.finished) continue;
      const aiHit = stepAI(p.car, s.track, p.ai.state, p.ai.difficulty, p.ai.personality, dt);
      const aiCompleted = advanceLapProgress(p.progress, aiHit.progress, TOTAL_LAPS);
      if (aiCompleted && p.progress.finished) {
        p.progress.finishOrder = s.finishCounter++;
        p.progress.finishTime = s.raceElapsedTime;
      }
    }

    const ranked = [...s.participants].sort(compareParticipants);
    s.hud.updateRank(ranked.indexOf(player) + 1, s.participants.length);

    s.hud.updateSpeed(player.car.speedKmh);
    s.hud.updateLapTime(s.lapTime);
    s.hud.drawMinimap(
      s.participants.map((p) => ({ position: p.car.group.position, color: p.color, isPlayer: p.isPlayer }))
    );

    s.cameraRig.update(dt, player.car.group);
    sound?.setEngineIntensity(player.car.speedKmh, MAX_SPEED_KMH);

    if (player.progress.finished) {
      s.raceOver = true;
      showResults(s);
    }
  }

  renderer.render(scene, camera);
}

animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
