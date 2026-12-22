import { Platform } from 'react-native';

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export type LivenessStatus =
  | 'LOADING_MODEL'
  | 'NO_FACE'
  | 'MULTI_FACE'
  | 'ALIGN_FACE'
  | 'FACE_LOCKED'
  | 'BLINK_OR_TURN_DETECTED'
  | 'ERROR';

export interface LivenessTrackerState {
  lastVideoTimestampMs: number;
  eyesOpenSinceMs: number | null;
  faceLocked: boolean;
  eyeClosedSeen: boolean;
  baselineYaw: number | null;
  turnPeakSeen: boolean;
  verified: boolean;
  triggerType: 'BLINK' | 'HEAD_TURN' | null;
}

export interface LivenessFrameResult {
  status: LivenessStatus;
  progress: number;
  ovalColor: string;
  livenessPassed: boolean;
  triggerType: 'BLINK' | 'HEAD_TURN' | null;
}

let landmarkerSingleton: any = null;
let landmarkerInitPromise: Promise<any> | null = null;

export function createLivenessState(): LivenessTrackerState {
  return {
    lastVideoTimestampMs: -1,
    eyesOpenSinceMs: null,
    faceLocked: false,
    eyeClosedSeen: false,
    baselineYaw: null,
    turnPeakSeen: false,
    verified: false,
    triggerType: null
  };
}

export function resetLivenessState(state: LivenessTrackerState) {
  state.eyesOpenSinceMs = null;
  state.faceLocked = false;
  state.eyeClosedSeen = false;
  state.baselineYaw = null;
  state.turnPeakSeen = false;
  state.verified = false;
  state.triggerType = null;
}

export async function getFaceLandmarker(): Promise<any> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    throw new Error('On-device MediaPipe face liveness requires a web browser camera.');
  }

  if (landmarkerSingleton) {
    return landmarkerSingleton;
  }

  if (!landmarkerInitPromise) {
    landmarkerInitPromise = (async () => {
      try {
        const visionMod = await import('@mediapipe/tasks-vision');
        const { FilesetResolver, FaceLandmarker } = visionMod;
        const filesetResolver = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

        const baseOptions = {
          modelAssetPath: FACE_LANDMARKER_MODEL_URL
        };
        const commonConfig = {
          runningMode: 'VIDEO' as const,
          numFaces: 2,
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: 0.6,
          minFacePresenceConfidence: 0.6,
          minTrackingConfidence: 0.6
        };

        try {
          landmarkerSingleton = await FaceLandmarker.createFromOptions(filesetResolver, {
            ...commonConfig,
            baseOptions: { ...baseOptions, delegate: 'GPU' }
          });
        } catch {
          // Graceful fallback to CPU delegate for budget phones / devices without WebGL2 delegate
          landmarkerSingleton = await FaceLandmarker.createFromOptions(filesetResolver, {
            ...commonConfig,
            baseOptions: { ...baseOptions, delegate: 'CPU' }
          });
        }

        return landmarkerSingleton;
      } catch (err) {
        landmarkerInitPromise = null;
        throw err;
      }
    })();
  }

  return landmarkerInitPromise;
}

function getBlendshapeScore(categories: Array<{ categoryName: string; score: number }> | undefined, name: string): number {
  if (!Array.isArray(categories)) return 0;
  const hit = categories.find(c => c.categoryName === name);
  return hit ? Number(hit.score || 0) : 0;
}

export function analyzeVideoFrame(
  landmarker: any,
  video: HTMLVideoElement,
  state: LivenessTrackerState,
  nowMs: number
): LivenessFrameResult | null {
  if (Platform.OS !== 'web' || !landmarker || !video) return null;
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }

  // Strictly monotonic timestamp required by MediaPipe VIDEO mode
  const ts = nowMs <= state.lastVideoTimestampMs ? state.lastVideoTimestampMs + 1 : Math.floor(nowMs);
  state.lastVideoTimestampMs = ts;

  const result = landmarker.detectForVideo(video, ts);
  const faces: Array<Array<{ x: number; y: number; z?: number }>> = result?.faceLandmarks || [];

  // (a) Face Presence check — fail closed & reset immediately if face leaves frame
  if (faces.length === 0) {
    resetLivenessState(state);
    return {
      status: 'NO_FACE',
      progress: 0,
      ovalColor: '#dc2626',
      livenessPassed: false,
      triggerType: null
    };
  }

  // (b) Single Person Only
  if (faces.length > 1) {
    resetLivenessState(state);
    return {
      status: 'MULTI_FACE',
      progress: 15,
      ovalColor: '#d97706',
      livenessPassed: false,
      triggerType: null
    };
  }

  // (c) Centering & Distance Check across all 478 landmarks
  const landmarks = faces[0];
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (let i = 0; i < landmarks.length; i++) {
    const pt = landmarks[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const faceWidth = maxX - minX;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const isWellPositioned =
    faceWidth >= 0.18 &&
    faceWidth <= 0.85 &&
    centerX >= 0.25 &&
    centerX <= 0.75 &&
    centerY >= 0.20 &&
    centerY <= 0.80;

  if (!isWellPositioned) {
    resetLivenessState(state);
    return {
      status: 'ALIGN_FACE',
      progress: 35,
      ovalColor: '#d97706',
      livenessPassed: false,
      triggerType: null
    };
  }

  // (d) Active Liveness: Blink OR Head-Turn State Machine
  const blendCategories = result?.faceBlendshapes?.[0]?.categories;
  const eyeBlinkLeft = getBlendshapeScore(blendCategories, 'eyeBlinkLeft');
  const eyeBlinkRight = getBlendshapeScore(blendCategories, 'eyeBlinkRight');
  const blinkAvg = (eyeBlinkLeft + eyeBlinkRight) / 2;

  // Nose tip (1) relative to left cheek (234) and right cheek (454)
  const nose = landmarks[1];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  let yawRatio = 0.5;
  if (nose && leftCheek && rightCheek) {
    const leftEdge = Math.min(leftCheek.x, rightCheek.x);
    const span = Math.max(0.001, Math.abs(rightCheek.x - leftCheek.x));
    yawRatio = (nose.x - leftEdge) / span;
  }

  if (state.verified) {
    return {
      status: 'BLINK_OR_TURN_DETECTED',
      progress: 100,
      ovalColor: '#16a34a',
      livenessPassed: true,
      triggerType: state.triggerType
    };
  }

  // Step 1: Lock onto centered face with eyes open (< 0.25) for at least 350ms
  if (!state.faceLocked) {
    if (blinkAvg < 0.25) {
      if (state.eyesOpenSinceMs === null) {
        state.eyesOpenSinceMs = nowMs;
      }
      if (nowMs - state.eyesOpenSinceMs >= 350) {
        state.faceLocked = true;
        state.baselineYaw = yawRatio;
        return {
          status: 'FACE_LOCKED',
          progress: 55,
          ovalColor: '#0277bd',
          livenessPassed: false,
          triggerType: null
        };
      }
    } else {
      state.eyesOpenSinceMs = null;
    }

    return {
      status: 'ALIGN_FACE',
      progress: 40,
      ovalColor: '#0277bd',
      livenessPassed: false,
      triggerType: null
    };
  }

  // Step 2: Wait for Blink (close > 0.42 then re-open < 0.25) OR Head Turn (>= 0.14 yaw shift and return)
  if (blinkAvg > 0.42) {
    state.eyeClosedSeen = true;
    return {
      status: 'FACE_LOCKED',
      progress: 80,
      ovalColor: '#0277bd',
      livenessPassed: false,
      triggerType: null
    };
  }

  if (state.eyeClosedSeen && blinkAvg < 0.25) {
    state.verified = true;
    state.triggerType = 'BLINK';
    return {
      status: 'BLINK_OR_TURN_DETECTED',
      progress: 100,
      ovalColor: '#16a34a',
      livenessPassed: true,
      triggerType: 'BLINK'
    };
  }

  const baseYaw = state.baselineYaw ?? 0.5;
  const yawDelta = Math.abs(yawRatio - baseYaw);

  if (yawDelta >= 0.14) {
    state.turnPeakSeen = true;
    return {
      status: 'FACE_LOCKED',
      progress: 80,
      ovalColor: '#0277bd',
      livenessPassed: false,
      triggerType: null
    };
  }

  if (state.turnPeakSeen && yawDelta <= 0.08) {
    state.verified = true;
    state.triggerType = 'HEAD_TURN';
    return {
      status: 'BLINK_OR_TURN_DETECTED',
      progress: 100,
      ovalColor: '#16a34a',
      livenessPassed: true,
      triggerType: 'HEAD_TURN'
    };
  }

  return {
    status: 'FACE_LOCKED',
    progress: state.eyeClosedSeen || state.turnPeakSeen ? 80 : 55,
    ovalColor: '#0277bd',
    livenessPassed: false,
    triggerType: null
  };
}

// Captures a cleanly mirrored 240x240 JPEG snapshot directly from the live verified <video> feed
export function captureLiveSelfieFromVideo(video: HTMLVideoElement | null): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined' || !video) {
    return null;
  }
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }
  try {
    const size = 240;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const minDim = Math.min(video.videoWidth, video.videoHeight);
    const sx = (video.videoWidth - minDim) / 2;
    const sy = (video.videoHeight - minDim) / 2;

    // Mirror horizontally to match natural front-camera preview
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, minDim, minDim, 0, 0, size, size);

    return canvas.toDataURL('image/jpeg', 0.76);
  } catch {
    return null;
  }
}
