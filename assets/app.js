"use strict";
/* Orientation Lock Camera — GitHub Pages version v20261231a.
   Canonical behaviour ported from the in-Muse v2026.12.31-4 app:
   chosen portrait/landscape locks viewfinder + output, the whole frame
   counter-rotates continuously with the horizon (unwrapped roll, no
   45-degree quadrant flip), digital simulated gimbal, full screen.
   Everything runs on-device; no external hosts. */

var VERSION = "v20261231a";
var SETTINGS_KEY = "orientation-lock-camera-settings-v1";
var RELOAD_FLAG = "orientation-lock-camera-sw-reloaded";

/* ================= pure math (also unit-tested in node) ================= */
var LevelMath = (function () {
  function rad(d) { return d * Math.PI / 180; }
  function deg(r) { return r * 180 / Math.PI; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function wrap180(d) {
    d = ((d + 180) % 360 + 360) % 360 - 180;
    return d === -180 ? 180 : d;
  }
  /* Device roll phi (degrees, clockwise positive) from beta/gamma.
     Gravity in device coords g = (cos(beta)sin(gamma), -sin(beta), -cos(beta)cos(gamma));
     phi is the angle of the down direction from the screen's down axis.
     Continuous through 45/90/180 — atan2, never quadrant-wrapped. */
  function phiFromBetaGamma(beta, gamma) {
    var gx = Math.cos(rad(beta)) * Math.sin(rad(gamma));
    var gy = -Math.sin(rad(beta));
    return deg(Math.atan2(gx, -gy));
  }
  /* Residual tilt relative to the page. screenAngle is
     screen.orientation.angle (0/90/180/270). The residual is unwrapped
     against the previous value so tilting 0->45->60->90->180 rotates
     the frame continuously in one direction with no sign flip.
     When the page itself rotates (screenAngle changes) the reference
     resets: the CSS rotation jump is exactly compensated by the page
     rotation, so the frame's physical orientation stays continuous. */
  function createResidualState() {
    return { unwrapped: 0, screenAngle: null, started: false };
  }
  function updateResidual(state, phi, screenAngle) {
    var raw = wrap180(phi + screenAngle);
    if (!state.started || state.screenAngle !== screenAngle) {
      state.unwrapped = raw;
      state.screenAngle = screenAngle;
      state.started = true;
    } else {
      var k = Math.round((state.unwrapped - raw) / 360);
      state.unwrapped = raw + 360 * k;
    }
    return state.unwrapped;
  }
  function frameRotation(residual, autoLevel, sensorOk) {
    return (autoLevel && sensorOk) ? -residual : 0;
  }
  /* Canvas draw rotation. Bitmap horizon ends level (saved file level);
     frame element rotation + page tilt then make the preview horizon
     physically level too — exactly one physical correction. */
  function imageCorrection(residual, autoLevel, sensorOk, mirror, manualDeg) {
    var c = 0;
    if (autoLevel && sensorOk) c = mirror ? residual : -residual;
    return c + (manualDeg || 0);
  }
  function frameSize(stageW, stageH, aspect) {
    var w = stageW, h = w / aspect;
    if (h > stageH) { h = stageH; w = h * aspect; }
    return { w: w, h: h };
  }
  /* Scale so the rotated frame bounding box stays inside the stage. */
  function fitScale(stageW, stageH, frameW, frameH, thetaDeg) {
    var c = Math.abs(Math.cos(rad(thetaDeg))), s = Math.abs(Math.sin(rad(thetaDeg)));
    var bw = frameW * c + frameH * s, bh = frameW * s + frameH * c;
    return Math.min(1, stageW / bw, stageH / bh);
  }
  /* Draw scale so the rotated, shifted source always covers the canvas
     (no black corners), reserving marginX/marginY for gimbal shift. */
  function coverScale(w, h, srcW, srcH, angleDeg, marginX, marginY) {
    var c = Math.cos(rad(angleDeg)), s = Math.sin(rad(angleDeg));
    var need = Math.max(w / srcW, h / srcH);
    [1, -1].forEach(function (sx) {
      [1, -1].forEach(function (sy) {
        [1, -1].forEach(function (oxs) {
          [1, -1].forEach(function (oys) {
            var x = sx * w / 2 - oxs * marginX;
            var y = sy * h / 2 - oys * marginY;
            var rx = x * c + y * s;   /* rotate by -angle */
            var ry = -x * s + y * c;
            need = Math.max(need, 2 * Math.abs(rx) / srcW, 2 * Math.abs(ry) / srcH);
          });
        });
      });
    });
    return need;
  }
  function outputDims(orient, srcW, srcH) {
    var tw = orient === "portrait" ? 1080 : 1920;
    var th = orient === "portrait" ? 1920 : 1080;
    var scale = 1;
    if (srcW > 0 && srcH > 0) {
      scale = Math.min(1, Math.max(srcW, srcH) / 1920, Math.min(srcW, srcH) / 1080);
    }
    var w = Math.max(2, Math.round(tw * scale / 2) * 2);
    var h = Math.max(2, Math.round(th * scale / 2) * 2);
    return { w: w, h: h };
  }
  /* Camera forward yaw/pitch (degrees) from alpha/beta/gamma. */
  function yawPitch(alpha, beta, gamma, facing) {
    var a = rad(alpha || 0), b = rad(beta || 0), g = rad(gamma || 0);
    var col3 = [
      Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g),
      Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g),
      Math.cos(b) * Math.cos(g)
    ];
    var s = facing === "user" ? 1 : -1;
    var fx = s * col3[0], fy = s * col3[1], fz = s * col3[2];
    return {
      yaw: deg(Math.atan2(fx, fy)),
      pitch: deg(Math.asin(clamp(fz, -1, 1)))
    };
  }
  return {
    rad: rad, deg: deg, clamp: clamp, wrap180: wrap180,
    phiFromBetaGamma: phiFromBetaGamma,
    createResidualState: createResidualState, updateResidual: updateResidual,
    frameRotation: frameRotation, imageCorrection: imageCorrection,
    frameSize: frameSize, fitScale: fitScale, coverScale: coverScale,
    outputDims: outputDims, yawPitch: yawPitch
  };
})();

var GimbalMath = (function () {
  var clamp = LevelMath.clamp, wrap180 = LevelMath.wrap180;
  function createState() {
    return {
      refYaw: null, refPitch: null, filtYaw: null, filtPitch: null,
      manualX: 0, manualY: 0, ox: 0, oy: 0
    };
  }
  function recenter(state, yaw, pitch) {
    if (yaw != null) { state.refYaw = yaw; state.filtYaw = yaw; }
    if (pitch != null) { state.refPitch = pitch; state.filtPitch = pitch; }
    state.manualX = 0; state.manualY = 0;
  }
  function deadband(d) {
    var a = Math.abs(d);
    if (a < 0.15) return 0;
    return Math.sign(d) * (a - 0.15);
  }
  /* input: {on, mode, strength01, hasSensor, yaw, pitch, joyX, joyY}
     joyX/joyY in -1..1 (right/down positive). Returns {ox, oy} in
     margin units -1..1; ox positive = image drawn right. */
  function step(state, input, dt) {
    dt = clamp(dt || 0.016, 0.001, 0.1);
    var s = clamp(input.strength01 == null ? 0.5 : input.strength01, 0, 1);
    if (input.on) {
      /* Joystick: stick right pans the view right (image moves left),
         stick up tilts the view up (image moves down). */
      state.manualX = clamp(state.manualX - (input.joyX || 0) * dt * 0.6, -1, 1);
      state.manualY = clamp(state.manualY - (input.joyY || 0) * dt * 0.6, -1, 1);
    }
    var stabX = 0, stabY = 0;
    if (input.on && input.hasSensor && input.mode !== "fpv" &&
        input.yaw != null && input.pitch != null) {
      if (state.refYaw == null) recenter(state, input.yaw, input.pitch);
      var marginDeg = 4 + 2 * s; /* ~±4-6 degrees of correction */
      var dYaw, dPitch;
      if (input.mode === "follow") {
        var tau = 0.6 + 0.6 * s;
        var k = 1 - Math.exp(-dt / tau);
        state.filtYaw += wrap180(input.yaw - state.filtYaw) * k;
        state.filtPitch += (input.pitch - state.filtPitch) * k;
        dYaw = wrap180(input.yaw - state.filtYaw);
        dPitch = input.pitch - state.filtPitch;
      } else { /* lock */
        state.filtYaw = input.yaw; state.filtPitch = input.pitch;
        dYaw = wrap180(input.yaw - state.refYaw);
        dPitch = input.pitch - state.refPitch;
      }
      stabX = clamp(-deadband(dYaw) / marginDeg, -1, 1);
      stabY = clamp(deadband(dPitch) / marginDeg, -1, 1);
    } else if (input.hasSensor && input.yaw != null) {
      /* Keep references fresh so enabling/mode-switching never jumps. */
      if (input.mode !== "lock" || !input.on) {
        state.refYaw = input.yaw; state.refPitch = input.pitch;
      }
      state.filtYaw = input.yaw; state.filtPitch = input.pitch;
    }
    var wantX = input.on ? clamp(stabX + state.manualX, -1, 1) : 0;
    var wantY = input.on ? clamp(stabY + state.manualY, -1, 1) : 0;
    var tauS = 0.04 + 0.12 * s;
    var a = 1 - Math.exp(-dt / tauS);
    state.ox += (wantX - state.ox) * a;
    state.oy += (wantY - state.oy) * a;
    return { ox: state.ox, oy: state.oy };
  }
  return { createState: createState, recenter: recenter, step: step };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = { LevelMath: LevelMath, GimbalMath: GimbalMath };
}

/* ================= i18n ================= */
var I18N = {
  zh: {
    title: "方向鎖定相機", help: "說明", close: "關閉",
    idleTitle: "方向鎖定相機",
    idleBody: "揀直式或橫式，viewfinder 同輸出尺寸就會鎖定，電話點拎都保持水平。",
    startCamera: "開啟相機", enableSensor: "啟用水平感應",
    portrait: "直式 9:16", landscape: "橫式 16:9",
    photo: "相片", video: "影片",
    lockPortrait: "直式 9:16 · 已鎖定", lockLandscape: "橫式 16:9 · 已鎖定",
    fullScreen: "全螢幕", exitFullScreen: "退出全螢幕",
    fsNative: "原生全螢幕", fsImmersive: "沉浸模式",
    switchCam: "前後鏡", stopCam: "停止", settings: "設定",
    recordLockNote: "錄影中：方向／模式／前後鏡已鎖定，搖桿照用得。",
    autoLevel: "自動水平", gimbal: "模擬雲台",
    gimbalLock: "鎖定", gimbalFollow: "跟隨", gimbalStrength: "雲台強度",
    grid: "格線", torch: "電筒", torchToggle: "開／關", zoom: "變焦",
    rotateCorrection: "方向校正", reset: "重置", fontSize: "字體大小",
    recenter: "回中",
    settingsNote: "語言、字體同所有設定會記喺呢部裝置。",
    lastCapture: "最近拍攝", shareSave: "分享／儲存", download: "下載",
    longPressNote: "亦可以長按上面預覽儲存。",
    sensorOn: "水平感應運作中：個框會即時跟住地平線轉。",
    sensorOff: "未有水平感應：個框跟住螢幕方向，唔會假郁。撳「啟用水平感應」俾權限。",
    sensorDenied: "水平感應權限被拒：個框跟住螢幕方向。可以喺瀏覽器設定重新允許動作感應。",
    sensorUnsupported: "呢部裝置／瀏覽器冇動作感應：個框跟住螢幕方向，搖桿照用得。",
    camStarting: "開啟相機中…", camOn: "相機運作中。",
    camDenied: "相機權限被拒。請喺瀏覽器設定允許相機，再撳開啟相機。",
    camNone: "找不到相機。", camBusy: "相機被其他 app 佔用，關閉其他相機 app 再試。",
    camError: "開唔到相機，請再試。", camStopped: "相機已停止。",
    camNeedStart: "先開啟相機。",
    micDenied: "麥克風權限被拒：今次錄影會靜音。",
    recording: "錄影中", recSaved: "影片已準備好，可以分享／儲存。",
    photoSaved: "相片已準備好，可以分享／儲存。",
    recUnsupported: "呢部裝置／瀏覽器唔支援錄影。",
    shareOpening: "開啟分享表中…", shareDone: "已分享／儲存。",
    shareCancelled: "已取消分享。", shareFailed: "分享失敗，請用下載或者長按預覽儲存。",
    downloadStarted: "下載已開始；如果冇反應，請長按預覽儲存。",
    torchUnsupported: "呢部裝置／瀏覽器唔支援電筒控制。",
    torchOn: "電筒已開。", torchOff: "電筒已關。",
    zoomUnsupported: "呢部裝置／瀏覽器唔支援變焦控制。",
    gimbalBadge: "雲台", gimbalOffBadge: "雲台關",
    frontCam: "前鏡", rearCam: "後鏡"
  },
  en: {
    title: "Orientation Lock Camera", help: "Help", close: "Close",
    idleTitle: "Orientation Lock Camera",
    idleBody: "Pick portrait or landscape and the viewfinder and output size stay locked and level however the phone is held.",
    startCamera: "Start camera", enableSensor: "Enable motion sensor",
    portrait: "Portrait 9:16", landscape: "Landscape 16:9",
    photo: "Photo", video: "Video",
    lockPortrait: "Portrait 9:16 · Locked", lockLandscape: "Landscape 16:9 · Locked",
    fullScreen: "Full screen", exitFullScreen: "Exit full screen",
    fsNative: "Native full screen", fsImmersive: "Immersive mode",
    switchCam: "Front/rear", stopCam: "Stop", settings: "Settings",
    recordLockNote: "Recording: orientation/mode/camera locked; joystick still works.",
    autoLevel: "Auto level", gimbal: "Simulated gimbal",
    gimbalLock: "Lock", gimbalFollow: "Follow", gimbalStrength: "Gimbal strength",
    grid: "Grid", torch: "Torch", torchToggle: "On/off", zoom: "Zoom",
    rotateCorrection: "Rotate correction", reset: "Reset", fontSize: "Font size",
    recenter: "Recenter",
    settingsNote: "Language, font size and all settings are remembered on this device.",
    lastCapture: "Last capture", shareSave: "Share / save", download: "Download",
    longPressNote: "You can also long-press the preview above to save.",
    sensorOn: "Motion sensor active: the frame follows the horizon in real time.",
    sensorOff: "No motion sensor yet: the frame follows the screen, no fake movement. Tap “Enable motion sensor”.",
    sensorDenied: "Motion permission denied: the frame follows the screen. Re-allow motion access in browser settings.",
    sensorUnsupported: "No motion sensor on this device/browser: the frame follows the screen; the joystick still works.",
    camStarting: "Starting camera…", camOn: "Camera running.",
    camDenied: "Camera permission denied. Allow camera access in browser settings, then tap Start camera.",
    camNone: "No camera found.", camBusy: "Camera is in use by another app. Close it and retry.",
    camError: "Could not start the camera. Please retry.", camStopped: "Camera stopped.",
    camNeedStart: "Start the camera first.",
    micDenied: "Microphone denied: this recording will be silent.",
    recording: "Recording", recSaved: "Video ready to share/save.",
    photoSaved: "Photo ready to share/save.",
    recUnsupported: "Recording is not supported on this device/browser.",
    shareOpening: "Opening share sheet…", shareDone: "Shared/saved.",
    shareCancelled: "Share cancelled.", shareFailed: "Share failed. Use Download or long-press the preview.",
    downloadStarted: "Download started; if nothing happens, long-press the preview to save.",
    torchUnsupported: "Torch control is not supported on this device/browser.",
    torchOn: "Torch on.", torchOff: "Torch off.",
    zoomUnsupported: "Zoom control is not supported on this device/browser.",
    gimbalBadge: "Gimbal", gimbalOffBadge: "Gimbal off",
    frontCam: "Front camera", rearCam: "Rear camera"
  }
};

/* ================= app ================= */
function initApp() {
  var $ = function (id) { return document.getElementById(id); };
  var els = {};
  ["app","topbar","titleTxt","versionChip","langBtn","helpBtn","stage","frameWrap",
   "viewCanvas","gridOverlay","horizonLine","tiltTxt","lockBadge","gimbalBadge",
   "offsetBox","offsetDot","recBadge","recTime","idleCard","idleMsg","startBtn",
   "sensorBtnIdle","fsModeBadge","exitFsBtn","joystickWrap","joystick","joyKnob",
   "recenterBtn","statusLine","settingsPanel","levelSwitch","sensorBtn",
   "sensorStatus","gimbalSwitch","gimbalSeg","strengthRange","strengthOut",
   "gridSwitch","torchBtn","zoomRow","zoomRange","zoomOut","rotateBtn",
   "rotateResetBtn","rotateOut","fontSeg","capturePanel","captureImg",
   "captureVideo","captureName","shareBtn","downloadBtn","dock","orientSeg",
   "modeSeg","recordLockNote","fsBtn","switchBtn","shutterBtn","stopBtn",
   "settingsBtn","helpWrap","helpZh","helpEn","helpClose","srcVideo"
  ].forEach(function (id) { els[id] = $(id); });
  var ctx = els.viewCanvas.getContext("2d");

  var settings = {
    lang: "zh", font: "m", orient: "portrait", mode: "photo",
    facing: "environment", autoLevel: true, grid: false,
    gimbalOn: true, gimbalMode: "follow", strength: 50, manualDeg: 0
  };
  try {
    var saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (saved) Object.keys(settings).forEach(function (k) {
      if (saved[k] !== undefined) settings[k] = saved[k];
    });
  } catch (e) { /* storage unavailable: session-only */ }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
  }
  function t(key) { return (I18N[settings.lang] || I18N.zh)[key] || key; }

  var stream = null, micStream = null, recording = false, recorder = null;
  var recChunks = [], recStart = 0, recTimer = null, torchOn = false;
  var sensorOk = false, sensorState = "off"; /* off|on|denied|unsupported */
  var residualState = LevelMath.createResidualState();
  var residual = 0, residualSmooth = 0, lastYaw = null, lastPitch = null;
  var gimbal = GimbalMath.createState();
  var joyX = 0, joyY = 0, joyHeld = false;
  var capture = null, captureUrl = null;
  var fsActive = false, fsNative = false, fsTimer = null, savedScrollY = 0;
  var statusKey = null;

  function setStatus(key) {
    statusKey = key;
    els.statusLine.textContent = key ? t(key) : "";
  }
  function setIdleMsg(key) { els.idleMsg.textContent = key ? t(key) : ""; }

  /* ---------- language / font / static UI ---------- */
  function applyLang() {
    document.documentElement.lang = settings.lang === "zh" ? "zh-Hant" : "en";
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    els.langBtn.textContent = settings.lang === "zh" ? "English" : "中文";
    els.helpZh.hidden = settings.lang !== "zh";
    els.helpEn.hidden = settings.lang !== "en";
    els.sensorStatus.textContent = t(
      sensorState === "on" ? "sensorOn" :
      sensorState === "denied" ? "sensorDenied" :
      sensorState === "unsupported" ? "sensorUnsupported" : "sensorOff");
    els.sensorBtn.hidden = sensorState === "on" || sensorState === "unsupported";
    els.sensorBtnIdle.hidden = els.sensorBtn.hidden;
    if (statusKey) els.statusLine.textContent = t(statusKey);
    updateBadges();
  }
  function applyFont() {
    document.documentElement.className =
      settings.font === "s" ? "fs-s" : settings.font === "l" ? "fs-l" : "";
    els.fontSeg.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-fs") === settings.font);
    });
  }
  function segState(seg, attr, value) {
    seg.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute(attr) === value);
    });
  }
  function switchState(el, on) {
    el.classList.toggle("on", !!on);
    el.setAttribute("aria-checked", on ? "true" : "false");
  }
  function updateBadges() {
    els.lockBadge.textContent = t(settings.orient === "portrait" ? "lockPortrait" : "lockLandscape");
    var modeName = settings.gimbalMode === "lock" ? t("gimbalLock") :
      settings.gimbalMode === "follow" ? t("gimbalFollow") : "FPV";
    els.gimbalBadge.textContent = settings.gimbalOn
      ? t("gimbalBadge") + " · " + modeName : t("gimbalOffBadge");
    els.gimbalBadge.hidden = false;
    els.offsetBox.hidden = !settings.gimbalOn;
    els.joystickWrap.hidden = !settings.gimbalOn;
    els.rotateOut.textContent = settings.manualDeg ? ("+" + settings.manualDeg + "°") : "";
    els.rotateResetBtn.hidden = !settings.manualDeg;
    els.strengthOut.textContent = settings.strength + "%";
    if (fsActive) els.fsModeBadge.textContent = t(fsNative ? "fsNative" : "fsImmersive");
  }
  function applySettingsUI() {
    segState(els.orientSeg, "data-orient", settings.orient);
    segState(els.modeSeg, "data-mode", settings.mode);
    segState(els.gimbalSeg, "data-gm", settings.gimbalMode);
    switchState(els.levelSwitch, settings.autoLevel);
    switchState(els.gimbalSwitch, settings.gimbalOn);
    switchState(els.gridSwitch, settings.grid);
    els.gridOverlay.hidden = !settings.grid;
    els.strengthRange.value = settings.strength;
    els.shutterBtn.classList.toggle("recording", recording);
    updateBadges();
  }

  /* ---------- layout / render ---------- */
  function screenAngle() {
    var a = null;
    if (window.screen && screen.orientation && typeof screen.orientation.angle === "number") {
      a = screen.orientation.angle;
    } else if (typeof window.orientation === "number") {
      a = window.orientation;
    }
    if (a == null) a = window.innerWidth > window.innerHeight ? 90 : 0;
    return ((Math.round(a / 90) * 90) % 360 + 360) % 360;
  }
  function layoutFrame(theta) {
    var sw = els.stage.clientWidth, sh = els.stage.clientHeight;
    if (!sw || !sh) return;
    var aspect = settings.orient === "portrait" ? 9 / 16 : 16 / 9;
    var size = LevelMath.frameSize(sw, sh, aspect);
    var scale = LevelMath.fitScale(sw, sh, size.w, size.h, theta);
    els.frameWrap.style.width = size.w + "px";
    els.frameWrap.style.height = size.h + "px";
    els.frameWrap.style.transform =
      "translate(-50%,-50%) rotate(" + theta + "deg) scale(" + scale + ")";
  }
  function syncCanvasDims() {
    if (recording) return; /* dimensions never change mid-recording */
    var v = els.srcVideo;
    var dims = LevelMath.outputDims(settings.orient, v.videoWidth || 0, v.videoHeight || 0);
    if (els.viewCanvas.width !== dims.w || els.viewCanvas.height !== dims.h) {
      els.viewCanvas.width = dims.w;
      els.viewCanvas.height = dims.h;
    }
  }
  var lastFrameT = performance.now();
  function render(now) {
    requestAnimationFrame(render);
    var dt = Math.min(0.1, Math.max(0.001, (now - lastFrameT) / 1000));
    lastFrameT = now;
    /* Smooth the unwrapped residual (continuity preserved). */
    var k = 1 - Math.exp(-dt / 0.04);
    residualSmooth += (residual - residualSmooth) * k;
    var theta = LevelMath.frameRotation(residualSmooth, settings.autoLevel, sensorOk);
    layoutFrame(theta);

    var g = GimbalMath.step(gimbal, {
      on: settings.gimbalOn, mode: settings.gimbalMode,
      strength01: settings.strength / 100,
      hasSensor: sensorOk, yaw: lastYaw, pitch: lastPitch,
      joyX: joyX, joyY: joyY
    }, dt);
    els.offsetDot.style.left = (50 + g.ox * 42) + "%";
    els.offsetDot.style.top = (50 + g.oy * 42) + "%";

    var tiltDisp = LevelMath.wrap180(residualSmooth);
    els.tiltTxt.textContent = (sensorOk ? tiltDisp.toFixed(1) + "°" : "—");
    var distLevel = Math.abs(((tiltDisp % 90) + 90) % 90);
    distLevel = Math.min(distLevel, 90 - distLevel);
    els.horizonLine.classList.toggle("level",
      sensorOk && settings.autoLevel && distLevel <= 1);

    var v = els.srcVideo;
    if (!stream || v.readyState < 2 || !v.videoWidth) return;
    syncCanvasDims();
    var w = els.viewCanvas.width, h = els.viewCanvas.height;
    var mirror = settings.facing === "user";
    var correction = LevelMath.imageCorrection(
      residualSmooth, settings.autoLevel, sensorOk, mirror, settings.manualDeg);
    var marginX = settings.gimbalOn ? w * 0.07 : 0;
    var marginY = settings.gimbalOn ? h * 0.07 : 0;
    var s = LevelMath.coverScale(w, h, v.videoWidth, v.videoHeight,
      correction, marginX, marginY);
    ctx.save();
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2 + g.ox * marginX, h / 2 + g.oy * marginY);
    ctx.rotate(LevelMath.rad(correction));
    ctx.scale(mirror ? -s : s, s);
    ctx.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2);
    ctx.restore();
  }

  /* ---------- sensor ---------- */
  function onOrientation(e) {
    if (e.beta == null || e.gamma == null) return;
    if (!sensorOk) {
      sensorOk = true; sensorState = "on"; applyLang();
    }
    var phi = LevelMath.phiFromBetaGamma(e.beta, e.gamma);
    residual = LevelMath.updateResidual(residualState, phi, screenAngle());
    var yp = LevelMath.yawPitch(e.alpha, e.beta, e.gamma, settings.facing);
    lastYaw = yp.yaw; lastPitch = yp.pitch;
  }
  function enableSensor() {
    if (typeof DeviceOrientationEvent === "undefined") {
      sensorState = "unsupported"; applyLang(); return;
    }
    function listen() {
      window.addEventListener("deviceorientation", onOrientation);
      /* If no event arrives, say so plainly instead of faking movement. */
      setTimeout(function () {
        if (!sensorOk && sensorState !== "denied") {
          sensorState = "unsupported"; applyLang();
        }
      }, 2500);
    }
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      DeviceOrientationEvent.requestPermission().then(function (res) {
        if (res === "granted") listen();
        else { sensorState = "denied"; applyLang(); }
      }).catch(function () { sensorState = "denied"; applyLang(); });
    } else {
      listen();
    }
  }

  /* ---------- camera ---------- */
  function stopTracks(s) {
    if (s) s.getTracks().forEach(function (tr) { tr.stop(); });
  }
  function camErrorKey(err) {
    var n = err && err.name;
    if (n === "NotAllowedError" || n === "SecurityError") return "camDenied";
    if (n === "NotFoundError" || n === "OverconstrainedError") return "camNone";
    if (n === "NotReadableError" || n === "AbortError") return "camBusy";
    return "camError";
  }
  function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setIdleMsg("camNone"); setStatus("camNone"); return;
    }
    setIdleMsg("camStarting"); setStatus("camStarting");
    stopTracks(stream); stream = null;
    navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: settings.facing },
        width: { ideal: 1920 }, height: { ideal: 1080 }
      },
      audio: false
    }).then(function (s) {
      stream = s;
      els.srcVideo.srcObject = s;
      els.idleCard.hidden = true;
      setStatus("camOn");
      syncCanvasDims();
      updateZoomUI();
    }).catch(function (err) {
      els.idleCard.hidden = false;
      setIdleMsg(camErrorKey(err)); setStatus(camErrorKey(err));
    });
  }
  function stopCamera() {
    if (recording) stopRecording();
    stopTracks(stream); stream = null;
    stopTracks(micStream); micStream = null;
    els.srcVideo.srcObject = null;
    torchOn = false;
    els.idleCard.hidden = false;
    setIdleMsg(null); setStatus("camStopped");
  }
  function videoTrack() {
    return stream ? stream.getVideoTracks()[0] : null;
  }
  function updateZoomUI() {
    var tr = videoTrack();
    var caps = tr && tr.getCapabilities ? tr.getCapabilities() : null;
    if (caps && caps.zoom && caps.zoom.max > caps.zoom.min) {
      els.zoomRow.hidden = false;
      els.zoomRange.min = caps.zoom.min;
      els.zoomRange.max = caps.zoom.max;
      els.zoomRange.step = caps.zoom.step || 0.1;
      var cur = tr.getSettings && tr.getSettings().zoom;
      els.zoomRange.value = cur || caps.zoom.min;
      els.zoomOut.textContent = Number(els.zoomRange.value).toFixed(1) + "×";
    } else {
      els.zoomRow.hidden = true;
    }
  }

  /* ---------- capture / save ---------- */
  function stamp() {
    var d = new Date(), p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }
  function captureName(kind, ext) {
    var orient = settings.orient;
    if (settings.lang === "zh") {
      return (orient === "portrait" ? "直式" : "橫式") +
        (kind === "photo" ? "照片-" : "影片-") + stamp() + "." + ext;
    }
    return orient + "-" + kind + "-" + stamp() + "." + ext;
  }
  function showCapture(blob, name, kind) {
    if (captureUrl) URL.revokeObjectURL(captureUrl);
    capture = { blob: blob, name: name, kind: kind };
    captureUrl = URL.createObjectURL(blob);
    els.capturePanel.hidden = false;
    els.captureName.textContent = name;
    if (kind === "photo") {
      els.captureImg.src = captureUrl; els.captureImg.hidden = false;
      els.captureVideo.hidden = true;
    } else {
      els.captureVideo.src = captureUrl; els.captureVideo.hidden = false;
      els.captureImg.hidden = true;
    }
    setStatus(kind === "photo" ? "photoSaved" : "recSaved");
  }
  function takePhoto() {
    if (!stream) { setStatus("camNeedStart"); return; }
    els.viewCanvas.toBlob(function (blob) {
      if (blob) showCapture(blob, captureName("photo", "jpg"), "photo");
    }, "image/jpeg", 0.92);
  }
  function ensureMic() {
    if (micStream && micStream.getAudioTracks().length) {
      return Promise.resolve(micStream.getAudioTracks()[0]);
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("micDenied"); return Promise.resolve(null);
    }
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      .then(function (s) { micStream = s; return s.getAudioTracks()[0] || null; })
      .catch(function () { setStatus("micDenied"); return null; });
  }
  function pickMime() {
    if (typeof MediaRecorder === "undefined") return null;
    var candidates = [
      "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4",
      "video/webm;codecs=vp9,opus", "video/webm"
    ];
    for (var i = 0; i < candidates.length; i++) {
      if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
    }
    return "";
  }
  function setRecordingUI() {
    var lock = recording;
    els.orientSeg.querySelectorAll("button").forEach(function (b) { b.disabled = lock; });
    els.modeSeg.querySelectorAll("button").forEach(function (b) { b.disabled = lock; });
    els.switchBtn.disabled = lock;
    els.recordLockNote.hidden = !lock;
    els.recBadge.hidden = !lock;
    els.shutterBtn.classList.toggle("recording", lock);
  }
  function startRecording() {
    if (!stream) { setStatus("camNeedStart"); return; }
    var mime = pickMime();
    if (mime == null || !els.viewCanvas.captureStream) {
      setStatus("recUnsupported"); return;
    }
    ensureMic().then(function (micTrack) {
      var cs = els.viewCanvas.captureStream(30);
      if (micTrack) cs.addTrack(micTrack);
      var opts = { videoBitsPerSecond: 12000000 };
      if (mime) opts.mimeType = mime;
      try { recorder = new MediaRecorder(cs, opts); }
      catch (e) { setStatus("recUnsupported"); return; }
      recChunks = [];
      recorder.ondataavailable = function (e) {
        if (e.data && e.data.size) recChunks.push(e.data);
      };
      recorder.onstop = function () {
        var type = (recorder && recorder.mimeType) || mime || "video/webm";
        var ext = type.indexOf("mp4") >= 0 ? "mp4" : "webm";
        var blob = new Blob(recChunks, { type: type });
        recording = false; setRecordingUI();
        clearInterval(recTimer);
        showCapture(blob, captureName("video", ext), "video");
      };
      recorder.start(250);
      recording = true; recStart = Date.now(); setRecordingUI();
      setStatus("recording");
      recTimer = setInterval(function () {
        var s = Math.floor((Date.now() - recStart) / 1000);
        els.recTime.textContent =
          String(Math.floor(s / 60)).padStart(2, "0") + ":" +
          String(s % 60).padStart(2, "0");
      }, 250);
    });
  }
  function stopRecording() {
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }
  function shareCapture() {
    if (!capture) return;
    var file = new File([capture.blob], capture.name, { type: capture.blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      setStatus("shareOpening");
      navigator.share({ files: [file], title: capture.name })
        .then(function () { setStatus("shareDone"); })
        .catch(function (err) {
          setStatus(err && err.name === "AbortError" ? "shareCancelled" : "shareFailed");
        });
    } else {
      downloadCapture();
    }
  }
  function downloadCapture() {
    if (!capture) return;
    var a = document.createElement("a");
    a.href = captureUrl; a.download = capture.name;
    document.body.appendChild(a); a.click(); a.remove();
    setStatus("downloadStarted");
  }

  /* ---------- full screen ---------- */
  function showOverlay() {
    document.body.classList.remove("overlay-hidden");
    resetFsTimer();
  }
  function resetFsTimer() {
    clearTimeout(fsTimer);
    if (!fsActive) return;
    fsTimer = setTimeout(function () {
      if (fsActive && !joyHeld && els.idleCard.hidden) {
        document.body.classList.add("overlay-hidden");
      }
    }, 3000);
  }
  function enterFs() {
    if (fsActive) return;
    savedScrollY = window.scrollY || 0;
    function engage(native) {
      fsActive = true; fsNative = native;
      document.body.classList.add("fs");
      els.exitFsBtn.hidden = false;
      els.fsModeBadge.hidden = false;
      updateBadges(); showOverlay();
    }
    if (els.app.requestFullscreen) {
      var p;
      try { p = els.app.requestFullscreen(); } catch (e) { p = null; }
      if (p && p.then) {
        p.then(function () { engage(!!document.fullscreenElement); })
         .catch(function () { engage(false); });
        return;
      }
      engage(!!document.fullscreenElement);
    } else {
      engage(false); /* immersive fallback: fills the app viewport */
    }
  }
  function exitFs() {
    if (!fsActive) return;
    fsActive = false;
    clearTimeout(fsTimer);
    document.body.classList.remove("fs", "overlay-hidden");
    els.exitFsBtn.hidden = true;
    els.fsModeBadge.hidden = true;
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
    window.scrollTo(0, savedScrollY);
  }
  document.addEventListener("fullscreenchange", function () {
    if (fsActive && fsNative && !document.fullscreenElement) exitFs();
  });
  var lastTapT = 0, tapTimer = null;
  els.stage.addEventListener("pointerup", function (e) {
    if (e.target.closest("button, #joystickWrap, #idleCard")) return;
    var now = Date.now();
    if (now - lastTapT < 350) {
      lastTapT = 0; clearTimeout(tapTimer);
      if (fsActive) exitFs(); else enterFs();
    } else {
      lastTapT = now;
      tapTimer = setTimeout(function () {
        if (fsActive) {
          if (document.body.classList.contains("overlay-hidden")) showOverlay();
          else document.body.classList.add("overlay-hidden");
        }
      }, 360);
    }
  });
  document.addEventListener("pointerdown", function () {
    if (fsActive && !document.body.classList.contains("overlay-hidden")) resetFsTimer();
  });

  /* ---------- controls ---------- */
  els.langBtn.addEventListener("click", function () {
    settings.lang = settings.lang === "zh" ? "en" : "zh";
    saveSettings(); applyLang();
  });
  els.helpBtn.addEventListener("click", function () { els.helpWrap.hidden = false; });
  els.helpClose.addEventListener("click", function () { els.helpWrap.hidden = true; });
  els.helpWrap.addEventListener("click", function (e) {
    if (e.target === els.helpWrap) els.helpWrap.hidden = true;
  });
  els.fontSeg.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    settings.font = b.getAttribute("data-fs");
    saveSettings(); applyFont();
  });
  els.orientSeg.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || recording) return;
    settings.orient = b.getAttribute("data-orient");
    saveSettings(); applySettingsUI(); syncCanvasDims();
  });
  els.modeSeg.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || recording) return;
    settings.mode = b.getAttribute("data-mode");
    saveSettings(); applySettingsUI();
  });
  els.gimbalSeg.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    settings.gimbalMode = b.getAttribute("data-gm");
    if (settings.gimbalMode === "lock") GimbalMath.recenter(gimbal, lastYaw, lastPitch);
    saveSettings(); applySettingsUI();
  });
  function bindSwitch(el, key, after) {
    el.addEventListener("click", function () {
      settings[key] = !settings[key];
      saveSettings(); applySettingsUI();
      if (after) after();
    });
  }
  bindSwitch(els.levelSwitch, "autoLevel");
  bindSwitch(els.gimbalSwitch, "gimbalOn", function () {
    if (settings.gimbalOn) GimbalMath.recenter(gimbal, lastYaw, lastPitch);
  });
  bindSwitch(els.gridSwitch, "grid");
  els.strengthRange.addEventListener("input", function () {
    settings.strength = Number(els.strengthRange.value);
    saveSettings(); updateBadges();
  });
  els.sensorBtn.addEventListener("click", enableSensor);
  els.sensorBtnIdle.addEventListener("click", enableSensor);
  els.startBtn.addEventListener("click", startCamera);
  els.stopBtn.addEventListener("click", stopCamera);
  els.switchBtn.addEventListener("click", function () {
    if (recording) return;
    settings.facing = settings.facing === "user" ? "environment" : "user";
    saveSettings();
    setStatus(settings.facing === "user" ? "frontCam" : "rearCam");
    if (stream) startCamera();
  });
  els.shutterBtn.addEventListener("click", function () {
    if (settings.mode === "photo") takePhoto();
    else if (recording) stopRecording();
    else startRecording();
  });
  els.settingsBtn.addEventListener("click", function () {
    els.settingsPanel.hidden = !els.settingsPanel.hidden;
  });
  els.fsBtn.addEventListener("click", enterFs);
  els.exitFsBtn.addEventListener("click", exitFs);
  els.shareBtn.addEventListener("click", shareCapture);
  els.downloadBtn.addEventListener("click", downloadCapture);
  els.rotateBtn.addEventListener("click", function () {
    settings.manualDeg = (settings.manualDeg + 90) % 360;
    saveSettings(); updateBadges();
  });
  els.rotateResetBtn.addEventListener("click", function () {
    settings.manualDeg = 0; saveSettings(); updateBadges();
  });
  els.torchBtn.addEventListener("click", function () {
    var tr = videoTrack();
    var caps = tr && tr.getCapabilities ? tr.getCapabilities() : null;
    if (!tr || !caps || !caps.torch) { setStatus("torchUnsupported"); return; }
    torchOn = !torchOn;
    tr.applyConstraints({ advanced: [{ torch: torchOn }] })
      .then(function () { setStatus(torchOn ? "torchOn" : "torchOff"); })
      .catch(function () { torchOn = false; setStatus("torchUnsupported"); });
  });
  els.zoomRange.addEventListener("input", function () {
    var tr = videoTrack(); if (!tr) return;
    var val = Number(els.zoomRange.value);
    els.zoomOut.textContent = val.toFixed(1) + "×";
    tr.applyConstraints({ advanced: [{ zoom: val }] })
      .catch(function () { setStatus("zoomUnsupported"); });
  });
  els.recenterBtn.addEventListener("click", function () {
    GimbalMath.recenter(gimbal, lastYaw, lastPitch);
  });

  /* Joystick: drag = pan/tilt velocity, release = hold position. */
  var joyPointer = null;
  function joyUpdate(e) {
    var r = els.joystick.getBoundingClientRect();
    var dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    var dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    var m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    joyX = dx; joyY = dy;
    els.joyKnob.style.transform =
      "translate(calc(-50% + " + dx * 26 + "px), calc(-50% + " + dy * 26 + "px))";
  }
  function joyEnd() {
    joyPointer = null; joyHeld = false; joyX = 0; joyY = 0;
    els.joyKnob.style.transform = "translate(-50%,-50%)";
    resetFsTimer();
  }
  els.joystick.addEventListener("pointerdown", function (e) {
    joyPointer = e.pointerId; joyHeld = true;
    els.joystick.setPointerCapture(e.pointerId);
    joyUpdate(e); e.preventDefault();
  });
  els.joystick.addEventListener("pointermove", function (e) {
    if (e.pointerId === joyPointer) joyUpdate(e);
  });
  els.joystick.addEventListener("pointerup", joyEnd);
  els.joystick.addEventListener("pointercancel", joyEnd);

  window.addEventListener("resize", function () { /* render loop re-fits */ });
  window.addEventListener("beforeunload", function () {
    stopTracks(stream); stopTracks(micStream);
  });

  /* ---------- service worker (own-prefix cleanup in sw.js) ---------- */
  if ("serviceWorker" in navigator &&
      (location.protocol === "https:" || location.hostname === "localhost")) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController) return; /* first install: never reload */
      try {
        if (sessionStorage.getItem(RELOAD_FLAG)) return;
        sessionStorage.setItem(RELOAD_FLAG, "1");
      } catch (e) { return; }
      location.reload();
    });
    navigator.serviceWorker.register("sw.js").then(function (reg) {
      if (reg.update) reg.update();
    }).catch(function () {});
  }

  applyFont();
  applySettingsUI();
  applyLang();
  setStatus(null);
  requestAnimationFrame(render);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }
}
