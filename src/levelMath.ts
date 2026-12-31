// Pure orientation / level math for Orientation Lock Camera.
//
// Model (reasoned explicitly to avoid double-rotation):
// - Browsers deliver getUserMedia frames upright relative to the device's
//   physical orientation quadrant: held portrait the stream is portrait and
//   the scene is upright; held landscape the stream is landscape and the
//   scene is upright. The frame is NOT pre-rotated to match the page UI when
//   the page UI is locked to a different quadrant (e.g. iOS rotation lock).
// - phi = device tilt: angle of the device's "up" axis from gravity-up,
//   0 = portrait upright, -90 = top pointing right, +90 = top pointing
//   left, 180 = upside down. Derived from DeviceOrientation beta/gamma via
//   the world-up vector in device coordinates:
//     u = (-cos(beta) sin(gamma), sin(beta), cos(beta) cos(gamma))
//     phi = atan2(u.x, u.y)
// - q = the page UI's quadrant expressed in the same sign convention
//   (0/180 for a portrait page, +/-90 for a landscape page), tracked
//   statefully from screen.orientation.angle / page aspect. The canvas
//   lives in page coordinates, so the scene's tilt inside the page is
//   (phi - q).
// - Correction C = -(phi - q) counter-rotates the drawn frame so the scene
//   is level in the canvas, and the viewfinder frame element itself is
//   CSS-rotated by R = (phi - q) so its edges stay parallel to gravity.
//   Both are CONTINUOUS, unwrapped rolls: they are never reduced modulo
//   90 degrees to the nearest quadrant. (The v-2 bug did exactly that for
//   R, so tilting past 45 degrees flipped the frame from about -45 to
//   about +45 degrees — a sudden reverse tilt.) Tilting 0 -> 45 -> 90
//   degrees counter-rotates the frame smoothly the whole way; with
//   rotation lock the frame keeps rotating past 45 toward 90 on screen
//   and shrinks to fit. When the page itself rotates (q jumps by 90),
//   R and C jump by the opposite 90 in page coordinates, which is exactly
//   compensated by the page rotation, so the frame's physical orientation
//   and the preview horizon do not move. Unwrapping against the previous
//   frame only removes equivalent-angle (360 degree) jumps, e.g. phi
//   crossing +/-180. Checks:
//     portrait page, phone tilted 20deg        -> C = -20, R = -20
//     portrait page locked, phone at 60deg     -> C = -60, R = +60 (no flip)
//     landscape page, phone landscape level    -> C = 0, R = 0
//     portrait page locked, phone landscape    -> C = -90, R = +90
//     portrait page, phone upside down         -> C = 180, R = 180
//   The chosen output aspect never enters this math: device rotation can
//   only change C and R, never the canvas size or aspect.

export type OrientChoice = "portrait" | "landscape";

export function wrap180(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * Unwrap a target angle against the previous frame's value: choose the
 * equivalent angle (target +/- k*360) nearest prevDeg, so the result moves
 * continuously and never jumps by ~360 when phi crosses +/-180. This only
 * removes full-turn equivalence; it must never be used modulo 90, which is
 * what flipped the frame at 45 degrees in v-2.
 */
export function unwrapDeg(targetDeg: number, prevDeg: number | null): number {
  if (prevDeg === null) return wrap180(targetDeg);
  return prevDeg + wrap180(targetDeg - prevDeg);
}

/** Device tilt phi in degrees from DeviceOrientation beta/gamma. */
export function phiFromBetaGamma(betaDeg: number, gammaDeg: number): number {
  const b = (betaDeg * Math.PI) / 180;
  const g = (gammaDeg * Math.PI) / 180;
  const ux = -Math.cos(b) * Math.sin(g);
  const uy = Math.sin(b);
  return (Math.atan2(ux, uy) * 180) / Math.PI;
}

/**
 * Page quadrant q in the same sign convention as phi, tracked statefully.
 * screen.orientation.angle maps directly (0 portrait, 90 top-left landscape,
 * 180 upside-down page, 270 top-right landscape -> q -90). It is trusted
 * only when its parity matches the page aspect (they change together during
 * rotation; a mismatch is a transient, and the previous q is still correct
 * for the not-yet-rotated page). Without a usable angle, q keeps its
 * previous value while the page parity is unchanged — so a landscape page
 * held while the phone passes portrait (rotation lock) never flips sign —
 * and steps by 90 in the direction the phone rotated when the page parity
 * flips. Initial prevQuadrant 0 also covers opening the app already in
 * landscape: the parity mismatch steps q to +/-90 by the sign of phi.
 * (iPhone never rotates its UI upside down, so a portrait page with no
 * screen angle is q 0 and an upside-down phone gets the full 180 roll.)
 */
export function pageQuadrant(
  phiDeg: number,
  pagePortrait: boolean,
  screenAngleDeg: number | null,
  prevQuadrant: number,
): number {
  if (screenAngleDeg !== null) {
    const anglePortrait = screenAngleDeg % 180 === 0;
    if (anglePortrait === pagePortrait) return wrap180(screenAngleDeg);
  }
  const prevPortrait = prevQuadrant % 180 === 0;
  if (prevPortrait === pagePortrait) return prevQuadrant;
  const dir = wrap180(phiDeg - prevQuadrant) >= 0 ? 90 : -90;
  return wrap180(prevQuadrant + dir);
}

export interface CorrectionInput {
  phiDeg: number | null; // null when sensor unavailable/denied
  pagePortrait: boolean;
  screenAngleDeg: number | null; // screen.orientation.angle, if available
  autoLevel: boolean;
  manualDeg: number; // user fallback correction, multiple of 90
  prevPageQuadrant: number; // q from the previous frame (stateful tracking)
  prevFrameDeg: number | null; // unwrapped frame rotation, previous frame
  prevCorrectionDeg: number | null; // unwrapped canvas correction, previous frame
}

export interface Correction {
  correctionDeg: number; // unwrapped rotation applied when drawing the frame
  frameDeg: number; // unwrapped CSS rotation of the viewfinder frame element
  tiltDeg: number | null; // phone tilt relative to the page quadrant (phi - q)
  pageQuadrantDeg: number; // q to feed back as prevPageQuadrant next frame
  frameStateDeg: number | null; // feed back as prevFrameDeg (null = restart)
  correctionStateDeg: number | null; // feed back as prevCorrectionDeg
  source: "sensor" | "off" | "fallback";
}

export function computeCorrection(input: CorrectionInput): Correction {
  const {
    phiDeg,
    pagePortrait,
    screenAngleDeg,
    autoLevel,
    manualDeg,
    prevPageQuadrant,
    prevFrameDeg,
    prevCorrectionDeg,
  } = input;
  if (phiDeg === null) {
    // No sensor: frame stays screen-aligned and the image is drawn as-is;
    // the manual +90 button is the escape hatch if the webview differs.
    // Keep tracking q from the screen angle when it is authoritative so
    // the first sensor frame starts from the right page quadrant.
    let q = prevPageQuadrant;
    if (screenAngleDeg !== null && (screenAngleDeg % 180 === 0) === pagePortrait) {
      q = wrap180(screenAngleDeg);
    }
    return {
      correctionDeg: wrap180(manualDeg),
      frameDeg: 0,
      tiltDeg: null,
      pageQuadrantDeg: q,
      frameStateDeg: null,
      correctionStateDeg: null,
      source: "fallback",
    };
  }
  const q = pageQuadrant(phiDeg, pagePortrait, screenAngleDeg, prevPageQuadrant);
  const roll = phiDeg - q; // continuous in phi; jumps only when the page rotates
  const tilt = wrap180(roll);
  if (!autoLevel) {
    // Auto-level off: frame and image follow the phone exactly (no
    // levelling, no quadrant uprighting — that uprighting was another
    // 45-degree flip). Manual +90 remains available, e.g. rotation-locked
    // sideways shooting. Unwrapped so manual steps rotate +90 each press.
    const correctionDeg = unwrapDeg(manualDeg, prevCorrectionDeg);
    return {
      correctionDeg,
      frameDeg: 0,
      tiltDeg: tilt,
      pageQuadrantDeg: q,
      frameStateDeg: null,
      correctionStateDeg: correctionDeg,
      source: "off",
    };
  }
  const frameDeg = unwrapDeg(roll, prevFrameDeg);
  const correctionDeg = unwrapDeg(-roll + manualDeg, prevCorrectionDeg);
  return {
    correctionDeg,
    frameDeg,
    tiltDeg: tilt,
    pageQuadrantDeg: q,
    frameStateDeg: frameDeg,
    correctionStateDeg: correctionDeg,
    source: "sensor",
  };
}

/**
 * Scale so a vw x vh frame rotated by correctionDeg fully covers a W x H
 * canvas (no black corners): the rotated frame must span the canvas extent
 * projected onto both frame axes.
 */
export function coverScale(
  vw: number,
  vh: number,
  canvasW: number,
  canvasH: number,
  correctionDeg: number,
): number {
  const c = Math.abs(Math.cos((correctionDeg * Math.PI) / 180));
  const s = Math.abs(Math.sin((correctionDeg * Math.PI) / 180));
  return Math.max((canvasW * c + canvasH * s) / vw, (canvasW * s + canvasH * c) / vh);
}

/**
 * Fixed output dimensions for the chosen orientation. The long side is
 * 1920 unless the source is smaller, in which case it scales down (even
 * numbers, short side at least 360). Depends only on the user's choice and
 * the source size at camera start — never on device rotation.
 */
export function outputDims(
  choice: OrientChoice,
  sourceLongSide: number | null,
): { width: number; height: number } {
  let long = 1920;
  if (sourceLongSide !== null && sourceLongSide > 0 && sourceLongSide < 1920) {
    long = Math.max(640, Math.round(sourceLongSide / 2) * 2);
  }
  const short = Math.round((long * 9) / 16 / 2) * 2;
  return choice === "portrait"
    ? { width: short, height: long }
    : { width: long, height: short };
}

// ---- Real-time level frame -------------------------------------------------
// The frame element is rotated in page coordinates by the continuous roll
// R = phi - q (computeCorrection, unwrapped), so its edges stay parallel
// to gravity at every moment, through and beyond 45 degrees. Sign check:
// phone rotated clockwise 20deg => phi=-20, q=0, CSS rotate(-20deg)
// counter-rotates the frame against the phone; at 60deg clockwise R=-60,
// at 90deg R=-90 — same direction the whole way, never a sign flip. The
// canvas pixels keep exactly one level correction C = -(phi - q); the
// frame rotation is presentational only, so preview horizon, frame edges
// and the saved file are all level with no double correction, and the crop
// the user sees is exactly the crop that is saved. fitScale shrinks the
// rotated frame so it stays inside the stage at large angles.

/** Scale (<=1) so a w x h frame rotated by rotDeg fits inside the stage. */
export function fitScale(
  w: number,
  h: number,
  stageW: number,
  stageH: number,
  rotDeg: number,
): number {
  if (w <= 0 || h <= 0 || stageW <= 0 || stageH <= 0) return 1;
  const r = (rotDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  const bw = w * c + h * s;
  const bh = w * s + h * c;
  return Math.min(1, stageW / bw, stageH / bh);
}

// ---- Simulated (digital) gimbal --------------------------------------------
// Overscan crop: keep the central cropFraction of the frame and shift the
// crop window inside the reserved margin. At full strength cropFraction is
// 0.86, leaving about +/-4-6 degrees of pan/tilt correction (narrower field
// of view is the cost). Roll is handled by the horizon lock above; this
// section handles yaw/pitch only.

export type GimbalMode = "lock" | "follow" | "fpv";

/**
 * Camera forward direction (back camera) as azimuth/elevation in degrees.
 * DeviceOrientation rotations are intrinsic Z(alpha)-X(beta)-Y(gamma);
 * device axes x right, y toward the top, z out of the screen, so the back
 * camera looks along -z. Elevation does not need alpha; azimuth does.
 * Checks: upright facing north (a0,b90,g0) -> az 0, el 0; facing east
 * (a270) -> az 90; pitched up 10deg (b100) -> el 10.
 */
export function forwardAzEl(
  alphaDeg: number | null,
  betaDeg: number,
  gammaDeg: number,
): { azDeg: number | null; elDeg: number } {
  const b = (betaDeg * Math.PI) / 180;
  const g = (gammaDeg * Math.PI) / 180;
  const x1 = -Math.sin(g);
  const y1 = Math.cos(g) * Math.sin(b);
  const z1 = -Math.cos(g) * Math.cos(b);
  const elDeg = (Math.asin(Math.max(-1, Math.min(1, z1))) * 180) / Math.PI;
  if (alphaDeg === null) return { azDeg: null, elDeg };
  const a = (alphaDeg * Math.PI) / 180;
  const x = x1 * Math.cos(a) - y1 * Math.sin(a);
  const y = x1 * Math.sin(a) + y1 * Math.cos(a);
  return { azDeg: (Math.atan2(x, y) * 180) / Math.PI, elDeg };
}

/** Central crop fraction for a gimbal strength in [0,1]; 0.86 at full. */
export function cropFractionForStrength(strength01: number): number {
  const s = Math.max(0, Math.min(1, strength01));
  return 1 - 0.14 * s;
}

/** Margin each side as a fraction of the crop size. */
export function marginFraction(cropFraction: number): number {
  if (cropFraction >= 1) return 0;
  return (1 - cropFraction) / (2 * cropFraction);
}

/** Piecewise soft clamp to [-1,1]: linear to 0.8, then eases to the margin. */
export function softClampNorm(raw: number): number {
  const a = Math.abs(raw);
  if (a <= 0.8) return raw;
  const over = 0.8 + 0.2 * (1 - Math.exp(-(a - 0.8) / 0.2));
  return Math.sign(raw) * Math.min(1, over);
}

export interface GimbalState {
  refAzDeg: number | null;
  refElDeg: number | null;
  stabX: number; // stabilization offset, normalized to the margin [-1,1]
  stabY: number;
  manualX: number; // joystick offset, normalized [-1,1]
  manualY: number;
}

export function initialGimbalState(): GimbalState {
  return { refAzDeg: null, refElDeg: null, stabX: 0, stabY: 0, manualX: 0, manualY: 0 };
}

export interface GimbalInput {
  enabled: boolean;
  mode: GimbalMode;
  strength01: number;
  azDeg: number | null; // null: no yaw (alpha unavailable / no sensor)
  elDeg: number | null; // null: no sensor at all
  maxDegX: number; // pan correction range in degrees (margin x field of view)
  maxDegY: number;
  joyX: number; // joystick deflection [-1,1], right positive
  joyY: number; // down positive (screen coordinates)
  facingSign: number; // +1 rear camera, -1 front (mirrored preview)
  dtSec: number;
}

const DEADBAND_DEG = 0.12;

function deadbandedNorm(deltaDeg: number, maxDeg: number): number {
  if (maxDeg <= DEADBAND_DEG) return 0;
  const a = Math.abs(deltaDeg);
  if (a <= DEADBAND_DEG) return 0;
  // Rescale so the full margin is still reached at maxDeg.
  return (Math.sign(deltaDeg) * (a - DEADBAND_DEG)) / (maxDeg - DEADBAND_DEG);
}

/**
 * One gimbal step. Lock holds the reference direction (counter-shifting the
 * crop, soft-clamped at the margin; beyond the margin the crop pins at
 * the edge and the view follows the phone, with no jump or black edge). Follow low-passes
 * the reference direction (tau 0.6-1.2s by strength) so pans glide after
 * the phone. FPV applies no pan/tilt stabilization. The joystick integrates
 * a manual offset that combines with stabilization; the total is clamped
 * (elliptically) to the margin.
 */
export function stepGimbal(
  state: GimbalState,
  input: GimbalInput,
): { state: GimbalState; totalX: number; totalY: number } {
  const dt = Math.max(0, Math.min(0.05, input.dtSec));
  const next: GimbalState = { ...state };

  if (!input.enabled) {
    next.refAzDeg = null;
    next.refElDeg = null;
    next.manualX = 0;
    next.manualY = 0;
    const a = 1 - Math.exp(-dt / 0.1);
    next.stabX += (0 - next.stabX) * a;
    next.stabY += (0 - next.stabY) * a;
    return { state: next, totalX: next.stabX, totalY: next.stabY };
  }

  // Joystick: velocity proportional to deflection, holds on release.
  next.manualX = Math.max(-1, Math.min(1, next.manualX + input.joyX * 0.7 * dt));
  next.manualY = Math.max(-1, Math.min(1, next.manualY + input.joyY * 0.7 * dt));

  let targetX = 0;
  let targetY = 0;
  if (input.elDeg !== null) {
    if (next.refElDeg === null) next.refElDeg = input.elDeg;
    if (input.azDeg !== null && next.refAzDeg === null) next.refAzDeg = input.azDeg;

    if (input.mode === "fpv") {
      next.refElDeg = input.elDeg;
      if (input.azDeg !== null) next.refAzDeg = input.azDeg;
    } else if (input.mode === "follow") {
      const tau = 0.6 + 0.6 * Math.max(0, Math.min(1, input.strength01));
      const a = 1 - Math.exp(-dt / tau);
      next.refElDeg += (input.elDeg - next.refElDeg) * a;
      if (input.azDeg !== null && next.refAzDeg !== null) {
        next.refAzDeg = wrap180(next.refAzDeg + wrap180(input.azDeg - next.refAzDeg) * a);
      }
    }

    if (input.mode !== "fpv") {
      // Pitch: phone pitches up (+el) -> reference appears below centre ->
      // crop shifts down (+y). The reference itself never gets dragged:
      // beyond the margin the crop pins at the edge and the view follows
      // the phone, and returning to the reference direction recentres.
      const dEl = input.elDeg - next.refElDeg;
      targetY = softClampNorm(deadbandedNorm(dEl, input.maxDegY) * input.facingSign);

      // Yaw: phone pans right (+az) -> reference appears left of centre ->
      // crop shifts left (-x).
      if (input.azDeg !== null && next.refAzDeg !== null) {
        const dAz = wrap180(input.azDeg - next.refAzDeg);
        targetX = softClampNorm(-deadbandedNorm(dAz, input.maxDegX) * input.facingSign);
      }
    }
  } else {
    // No sensor: stabilization eases out, joystick still works. No fake data.
    next.refAzDeg = null;
    next.refElDeg = null;
  }

  // Velocity smoothing / tremor damping on the stabilization offset.
  const tauStab = input.mode === "follow" ? 0.05 : 0.05 + 0.1 * Math.max(0, Math.min(1, input.strength01));
  const aStab = 1 - Math.exp(-dt / tauStab);
  next.stabX += (targetX - next.stabX) * aStab;
  next.stabY += (targetY - next.stabY) * aStab;

  let totalX = next.stabX + next.manualX;
  let totalY = next.stabY + next.manualY;
  const mag = Math.hypot(totalX, totalY);
  if (mag > 1) {
    totalX /= mag;
    totalY /= mag;
  }
  return { state: next, totalX, totalY };
}
