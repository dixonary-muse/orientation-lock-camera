import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Crosshair,
  Download,
  Flashlight,
  Gauge,
  Info,
  Languages,
  LayoutGrid,
  Lock,
  Maximize,
  MicOff,
  Minimize,
  Power,
  RectangleHorizontal,
  RectangleVertical,
  RotateCw,
  Share2,
  Square,
  SwitchCamera,
  Trash2,
  Video,
  X,
} from "lucide-react";
import {
  computeCorrection,
  coverScale,
  cropFractionForStrength,
  fitScale,
  forwardAzEl,
  initialGimbalState,
  marginFraction,
  outputDims,
  phiFromBetaGamma,
  stepGimbal,
  type GimbalMode,
  type GimbalState,
  type OrientChoice,
} from "./levelMath";

const VERSION = "v20270101a";
const STORE_KEY = "orientation-lock-camera:v2";
const SHARED_LANG_KEY = "dixonary-lang";

type Lang = "zh" | "en";
type Mode = "photo" | "video";
type Facing = "environment" | "user";
type CamStatus = "idle" | "requesting" | "on" | "denied" | "none" | "error";
type SensorStatus = "unknown" | "granted" | "denied" | "unavailable";
type FsMode = "off" | "native" | "immersive";

interface Capture {
  id: number;
  kind: Mode;
  url: string;
  blob: Blob;
  name: string;
  orient: OrientChoice;
  width: number;
  height: number;
  mime: string;
}

const STR = {
  zh: {
    portrait: "直式",
    landscape: "橫式",
    locked: "已鎖定",
    photo: "相片",
    video: "影片",
    startCamera: "開啟相機",
    stopCamera: "關閉相機",
    retry: "再試",
    switchCamera: "轉前後鏡頭",
    shutter: "影相",
    startRec: "開始錄影",
    stopRec: "停止錄影",
    autoLevel: "自動水平",
    grid: "格線",
    torch: "電筒",
    torchUnsupported: "此鏡頭不支援電筒",
    zoomUnsupported: "此鏡頭不支援變焦",
    zoom: "變焦",
    correction: "方向校正 +90°",
    correctionReset: "重設校正",
    enableSensor: "啟用水平感應器",
    sensorOn: "水平感應器：開",
    sensorDenied: "水平感應器被拒絕：改用畫面方向保持直立，可用「方向校正」微調。",
    sensorUnavailable: "無水平感應器數據：改用畫面方向保持直立，可用「方向校正」微調。",
    sensorUnknown: "水平感應器未啟用：撳「啟用水平感應器」並允許，取景框先會跟住水平移動。",
    camDenied: "相機權限被拒絕。請在系統設定容許相機，再按再試。",
    camNone: "找不到相機。",
    camError: "相機開啟失敗",
    camIdle: "相機未開啟。揀好直式或橫式，再開啟相機。",
    camRequesting: "開啟相機中…",
    recordingLocked: "錄影中：方向、模式同鏡頭已鎖定，唔會中途改變尺寸。",
    micDenied: "咪高峰被拒絕：今次錄影無聲。",
    micOn: "錄影連聲音",
    level: "水平",
    tilt: "傾斜",
    shareSave: "分享／儲存",
    download: "下載",
    delete: "刪除",
    close: "關閉",
    help: "說明",
    captures: "已影",
    noCaptures: "未有相片或影片",
    savedPhoto: "已影相",
    savedVideo: "已錄好影片",
    shareOpening: "開啟分享中…",
    shareDone: "已分享",
    shareCancelled: "已取消分享",
    shareFailed: "分享失敗，改用下載",
    downloaded: "已下載",
    front: "前鏡",
    rear: "後鏡",
    formatNote: (f: string) => `格式 ${f}`,
    helpTitle: "點用同限制",
    helpBody: [
      "先揀直式 9:16 或橫式 16:9。Viewfinder 個框、影出嚟嘅相同影片，全部鎖定你揀嘅方向；電話點拎、轉得幾快、錄影中途轉向，都唔會改變。",
      "全螢幕：撳取景框左下角「全螢幕」掣或雙擊取景框進入，撳「退出全螢幕」或再雙擊退出；單擊取景框顯示／隱藏控制，控制約 3 秒無操作會自動隱藏，但退出掣會保留細細粒、隨時撳得到。裝置支援時會用原生全螢幕；唔支援嗰陣（例如 iPhone Safari）會自動改用 app 內沉浸模式填滿成個 app 畫面，個掣唔會無反應，畫面頂部會標明用緊原生定沉浸。限制要講明：喺 iPhone Safari 同主畫面 app 入面，頁面藏唔到電話狀態列，沉浸模式只能填滿頁面控制到嘅全部範圍。全螢幕時取景框會盡量放大、貼住畫面限制邊，但保持你揀嘅 9:16／16:9，唔拉伸、唔額外裁切嚟填滿，比例同螢幕唔同時只會有黑邊；水平旋轉、雲台、影相錄影同平時完全一樣，入／出全螢幕唔會重開鏡頭、唔會中斷錄影，退出後回復原本版面。",
      "取景框本身會即時跟隨水平線：電話傾斜幾多度，成個框（邊框、角標、徽章、格線、地平線）就即時反向旋轉幾多度，框邊時刻同真地平線平行，好似雲台鎖住個框浮喺螢幕；傾斜過 45° 去到 90° 甚至反轉，個框都係同一個方向連續咁轉，唔會突然反方向跳。開咗 iPhone 方向鎖定、螢幕保持直式嗰陣，個框會喺直式螢幕上繼續轉過 45° 向 90°，同時自動縮細確保唔出界，徽章同格線跟住一齊轉；無鎖定、螢幕跟住轉橫嗰陣，個框嘅實際方向一樣連續，唔會跳。框入面畫面同影出嚟嘅相同影片，地平線一樣保持水平，唔會雙重修正；傾斜角度愈大，中央裁切愈多、視野愈窄，呢個係保持水平嘅代價。需要容許「動作與方向」感應器：撳「開啟相機」時會一併要求，取景框右下角亦有「啟用水平感應器」掣；未批權限或無感應器時，取景框會跟隨螢幕方向並明講，唔會假郁。關閉「自動水平」時，取景框同畫面完全跟隨電話、唔做水平修正（方向鎖定下打橫拎，畫面會打側），水平線會顯示傾斜角度。另有「方向校正 +90°」按鈕手動修正。",
      "模擬雲台係數碼雲台：開啟時會裁切中央約 86% 畫面（強度愈高裁切愈多，視野愈窄），預留邊距即時移動裁切窗，抵消左右搖同上下俯仰。鎖定模式盡量保持原方向，超出邊距（約 ±4–6°）後畫面會跟隨電話，唔會黑邊或跳格；跟隨模式畫面會平滑咁追隨電話轉向，好似真雲台；FPV 模式唔做左右／俯仰平滑，但地平線鎖定仍然生效。虛擬搖桿可手動平移／俯仰（錄影中都用得），放手即停並保持位置，「回中」重設方向同手動偏移。框內小圓點顯示裁切窗即時位置。",
      "雲台限制要講明：只係數碼裁切，修正範圍只限預留邊距（約 ±4–6°），開啟時視野較窄；行路嘅上下彈跳同位移震動唔可以完全消除；感應器有延遲，極快嘅震動仍然會見到。無動作感應權限時雲台穩定唔會運作並會明講，但搖桿仍可手動移動畫面。",
      "取景係中央裁切：當電話方向同你揀嘅方向唔同（例如打橫拎電話影直式），視野會窄啲，呢個係鎖定方向嘅代價。",
      "輸出尺寸：直式 1080×1920、橫式 1920×1080；鏡頭解像度較低時會按比例縮細。網頁相機嘅解像度同幀率受瀏覽器限制，未必等於原生相機。",
      "影片格式視乎裝置支援：支援 MP4 就用 MP4，否則 WebM，會喺檔案名同提示講明。儲存請用「分享／儲存」揀儲存到相簿或檔案；亦可長按預覽儲存。",
      "設定（方向、模式、鏡頭、自動水平、格線）會記住，下次開啟自動回復；語言選擇會同其他 Dixonary GitHub 小工具共用。相片同影片只留喺呢部裝置，唔會上載。",
    ],
    storageSession: "注意：呢個環境唔容許持久儲存，設定只會喺今次開啟期間記住。",
    gimbal: "模擬雲台",
    gimbalOff: "雲台關閉",
    lockMode: "鎖定",
    followMode: "跟隨",
    fpvMode: "FPV",
    strength: "強度",
    joystick: "雲台搖桿：拖動平移或俯仰畫面",
    recenter: "回中",
    frameLevel: (d: string) => `取景框即時跟隨水平線 · 電話傾斜 ${d}°`,
    frameFollowPhone: "自動水平關閉：取景框跟隨電話，水平線顯示傾斜角度",
    frameScreenAligned: "未有水平感應：取景框跟隨螢幕方向，未跟隨水平線",
    gimbalNeedsSensor: "雲台穩定需要動作感應權限；搖桿仍可手動移動畫面",
    gimbalOffNote: "雲台關閉：使用全畫面視野",
    fovNote: (pct: number) => `雲台裁切中央約 ${pct}%，視野較窄`,
    fullScreen: "全螢幕",
    exitFullScreen: "退出全螢幕",
    fsNative: "原生全螢幕",
    fsImmersive: "沉浸全螢幕",
    filePortraitPhoto: "直式相片",
    fileLandscapePhoto: "橫式相片",
    filePortraitVideo: "直式影片",
    fileLandscapeVideo: "橫式影片",
  },
  en: {
    portrait: "Portrait",
    landscape: "Landscape",
    locked: "Locked",
    photo: "Photo",
    video: "Video",
    startCamera: "Start camera",
    stopCamera: "Stop camera",
    retry: "Retry",
    switchCamera: "Switch front/rear camera",
    shutter: "Take photo",
    startRec: "Start recording",
    stopRec: "Stop recording",
    autoLevel: "Auto-level",
    grid: "Grid",
    torch: "Torch",
    torchUnsupported: "Torch not supported on this camera",
    zoomUnsupported: "Zoom not supported on this camera",
    zoom: "Zoom",
    correction: "Rotate correction +90°",
    correctionReset: "Reset correction",
    enableSensor: "Enable level sensor",
    sensorOn: "Level sensor: on",
    sensorDenied: "Level sensor denied: using screen orientation to stay upright; use Rotate correction if needed.",
    sensorUnavailable: "No level sensor data: using screen orientation to stay upright; use Rotate correction if needed.",
    sensorUnknown: "Level sensor not enabled: tap \u201cEnable level sensor\u201d and allow access so the viewfinder can move with the horizon.",
    camDenied: "Camera permission denied. Allow camera in system settings, then retry.",
    camNone: "No camera found.",
    camError: "Could not start camera",
    camIdle: "Camera is off. Pick portrait or landscape, then start the camera.",
    camRequesting: "Starting camera…",
    recordingLocked: "Recording: orientation, mode and camera are locked so the size cannot change mid-clip.",
    micDenied: "Microphone denied: this recording is silent.",
    micOn: "Recording with sound",
    level: "Level",
    tilt: "Tilt",
    shareSave: "Share / Save",
    download: "Download",
    delete: "Delete",
    close: "Close",
    help: "Help",
    captures: "Captured",
    noCaptures: "No photos or videos yet",
    savedPhoto: "Photo taken",
    savedVideo: "Video recorded",
    shareOpening: "Opening share sheet…",
    shareDone: "Shared",
    shareCancelled: "Share cancelled",
    shareFailed: "Share failed, downloading instead",
    downloaded: "Downloaded",
    front: "Front",
    rear: "Rear",
    formatNote: (f: string) => `Format ${f}`,
    helpTitle: "How it works & limits",
    helpBody: [
      "Pick Portrait 9:16 or Landscape 16:9 first. The viewfinder frame, photos and videos all stay locked to your choice — however you hold or flip the phone, even mid-recording, it never changes.",
      "Full screen: tap the Full screen button at the viewfinder's lower-left or double-tap the viewfinder to enter; tap Exit full screen or double-tap again to leave. A single tap shows/hides the controls, which auto-hide after about 3 seconds without interaction — the exit pill always stays small but tappable. Where the device supports it, native full screen is used; where it does not (for example iPhone Safari) it automatically falls back to an in-app immersive mode filling the whole app viewport, so the button never does nothing, and a badge at the top says which mode is active. The limit, plainly: in iPhone Safari and the Home Screen app the page cannot hide the phone status bar; immersive mode fills everything the page controls. In full screen the frame grows as large as possible and touches the limiting screen edges, but keeps your chosen 9:16 / 16:9 — never stretched, never cropped beyond the chosen frame to fill; where the aspect differs from the screen there is letterbox only. Levelling, gimbal, photo and video behave exactly as in normal mode, entering/leaving never restarts the camera or interrupts recording, and exiting restores the previous layout.",
      "The viewfinder frame itself moves with the horizon in real time: tilt the phone and the whole frame (border, corner marks, badge, grid, horizon line) counter-rotates by the same amount, so the frame edges stay parallel to the real horizon like a gimbal-locked frame floating on screen. The rotation is continuous past 45° to 90° and beyond — the frame keeps turning the same way and never suddenly flips to the opposite tilt. With iPhone rotation lock on and the screen staying portrait, the frame keeps counter-rotating past 45° toward 90° on the portrait screen, shrinking to fit, with the badge and grid rotating with it; with rotation lock off and the screen turning landscape, the frame's physical orientation stays continuous across the page rotation with no jump. The preview, photos and videos stay level too, with no double correction; the larger the tilt, the more centre crop and the narrower the field of view — that is the cost of staying level. This needs motion/orientation sensor permission: starting the camera asks for it, and an \u201cEnable level sensor\u201d button sits at the viewfinder\u2019s bottom-right until granted; without it the frame stays screen-aligned and says so plainly — no fake movement. With Auto-level off, the frame and image follow the phone exactly with no levelling (held sideways under rotation lock, the image is sideways) and the horizon line shows the tilt. A Rotate correction +90° button is the manual fallback.",
      "The simulated gimbal is digital: when on, it crops to roughly the central 86% of the frame (stronger = more crop, narrower field of view) and shifts the crop window inside the reserved margin in real time to counter pan and tilt. Lock mode holds the reference direction; beyond the margin (about ±4–6°) the view follows the phone with no black edges or jumps. Follow mode glides after the phone like a real gimbal. FPV mode does no pan/tilt smoothing, but horizon lock still applies. The virtual joystick pans/tilts manually (including while recording), holds position on release, and Recenter resets the reference direction and manual offset. The dot inside the frame shows the crop window position in real time.",
      "Gimbal limits, plainly: it is a digital crop only, correction is limited to the reserved margin (about ±4–6°), and the field of view is narrower when on. Walking bounce and translation shake cannot be fully removed, and sensor latency means very fast shakes still show. Without motion permission, stabilization does not run and says so, but the joystick still moves the view manually.",
      "Framing is a centre crop: when the phone's orientation differs from your chosen one (e.g. holding the phone landscape for a portrait shot), the field of view is narrower. That is the cost of locking the orientation.",
      "Output is 1080×1920 portrait or 1920×1080 landscape, scaled down if the camera resolution is lower. Web camera resolution and frame rate are browser-limited and may not match the native camera app.",
      "Video is MP4 where the device supports it, otherwise WebM — the filename and notice say which. Use Share / Save to save to Photos or Files, or long-press the preview.",
      "Settings (orientation, mode, camera, auto-level, grid) are remembered for next time; the language choice is shared with the other Dixonary GitHub mini apps. Photos and videos stay on this device and are never uploaded.",
    ],
    storageSession: "Note: this environment does not allow persistent storage, so settings are remembered for this session only.",
    gimbal: "Simulated gimbal",
    gimbalOff: "Gimbal off",
    lockMode: "Lock",
    followMode: "Follow",
    fpvMode: "FPV",
    strength: "Strength",
    joystick: "Gimbal joystick: drag to pan or tilt the view",
    recenter: "Recenter",
    frameLevel: (d: string) => `Frame level with the horizon in real time · phone tilt ${d}°`,
    frameFollowPhone: "Auto-level off: frame follows the phone, horizon line shows the tilt",
    frameScreenAligned: "No level sensor: frame is screen-aligned, not horizon-locked",
    gimbalNeedsSensor: "Gimbal stabilization needs motion sensor permission; the joystick still moves the view manually",
    gimbalOffNote: "Gimbal off: full field of view",
    fovNote: (pct: number) => `Gimbal crops to the central ~${pct}%, narrower field of view`,
    fullScreen: "Full screen",
    exitFullScreen: "Exit full screen",
    fsNative: "Native full screen",
    fsImmersive: "Immersive full screen",
    filePortraitPhoto: "portrait-photo",
    fileLandscapePhoto: "landscape-photo",
    filePortraitVideo: "portrait-video",
    fileLandscapeVideo: "landscape-video",
  },
} as const;

interface Settings {
  lang: Lang;
  orient: OrientChoice;
  mode: Mode;
  facing: Facing;
  autoLevel: boolean;
  grid: boolean;
  manual: number;
  gimbalOn: boolean;
  gimbalMode: GimbalMode;
  gimbalStrength: number; // 20-100
}

const DEFAULTS: Settings = {
  lang: "zh",
  orient: "portrait",
  mode: "photo",
  facing: "environment",
  autoLevel: true,
  grid: true,
  manual: 0,
  gimbalOn: true,
  gimbalMode: "follow",
  gimbalStrength: 70,
};

function loadSettings(): { settings: Settings; storageOk: boolean } {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    const sharedLang = localStorage.getItem(SHARED_LANG_KEY);
    const lang: Lang = sharedLang === "zh" || sharedLang === "en"
      ? sharedLang
      : (saved.lang === "zh" || saved.lang === "en" ? saved.lang : DEFAULTS.lang);
    const settings = { ...DEFAULTS, ...saved, lang };
    localStorage.setItem(SHARED_LANG_KEY, lang);
    if (!raw) localStorage.setItem(STORE_KEY, JSON.stringify(settings));
    return { settings, storageOk: true };
  } catch {
    return { settings: DEFAULTS, storageOk: false };
  }
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function fmtTimer(secs: number): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(secs / 60))}:${p(secs % 60)}`;
}

export function App() {
  const [initial] = useState(loadSettings);
  const [lang, setLang] = useState<Lang>(initial.settings.lang);
  const [orient, setOrient] = useState<OrientChoice>(initial.settings.orient);
  const [mode, setMode] = useState<Mode>(initial.settings.mode);
  const [facing, setFacing] = useState<Facing>(initial.settings.facing);
  const [autoLevel, setAutoLevel] = useState(initial.settings.autoLevel);
  const [grid, setGrid] = useState(initial.settings.grid);
  const [manual, setManual] = useState(initial.settings.manual);
  const [gimbalOn, setGimbalOn] = useState(initial.settings.gimbalOn);
  const [gimbalMode, setGimbalMode] = useState<GimbalMode>(initial.settings.gimbalMode);
  const [gimbalStrength, setGimbalStrength] = useState(initial.settings.gimbalStrength);
  const [joy, setJoy] = useState({ x: 0, y: 0 });
  const [camStatus, setCamStatus] = useState<CamStatus>("idle");
  const [camError, setCamError] = useState("");
  const [sensorStatus, setSensorStatus] = useState<SensorStatus>("unknown");
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [micNotice, setMicNotice] = useState("");
  const [tilt, setTilt] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [flash, setFlash] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [caps, setCaps] = useState<{ torch: boolean; zoom: { min: number; max: number } | null }>({
    torch: false,
    zoom: null,
  });
  const [zoomVal, setZoomVal] = useState(1);
  const [frameBox, setFrameBox] = useState({ w: 270, h: 480 });
  const [fsMode, setFsMode] = useState<FsMode>("off");
  const [overlayVisible, setOverlayVisible] = useState(true);
  const isFs = fsMode !== "off";
  const [dims, setDims] = useState(() => outputDims(initial.settings.orient, null));

  const t = STR[lang];
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameWrapRef = useRef<HTMLDivElement | null>(null);
  const frameElRef = useRef<HTMLDivElement | null>(null);
  const indicatorDotRef = useRef<HTMLSpanElement | null>(null);
  const stageSizeRef = useRef({ w: 0, h: 0 });
  const frameBoxRef = useRef({ w: 270, h: 480 });
  const rawOrientRef = useRef<{ alpha: number | null; beta: number; gamma: number; at: number } | null>(null);
  const gimbalStateRef = useRef<GimbalState>(initialGimbalState());
  const joyRef = useRef({ x: 0, y: 0 });
  const cropCurRef = useRef(
    initial.settings.gimbalOn
      ? cropFractionForStrength(initial.settings.gimbalStrength / 100)
      : 1,
  );
  const streamRef = useRef<MediaStream | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingRef = useRef(false);
  const sourceLongRef = useRef<number | null>(null);
  const phiVecRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const pageQuadrantRef = useRef(0);
  const frameDegRef = useRef<number | null>(null);
  const correctionDegRef = useRef<number | null>(null);
  const freezeUntilRef = useRef(0);
  const lastStreamDimsRef = useRef<{ w: number; h: number } | null>(null);
  const captureIdRef = useRef(1);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const asideScrollRef = useRef(0);
  const pageScrollRef = useRef(0);
  const fsModeRef = useRef<FsMode>("off");
  const fsRef = useRef(false);
  const overlayVisibleRef = useRef(true);
  const overlayTimerRef = useRef<number | null>(null);
  const joyActiveRef = useRef(false);
  const camStatusRef = useRef<CamStatus>("idle");
  const sensorStatusRef = useRef<SensorStatus>("unknown");
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<number | null>(null);
  const settingsRef = useRef({ orient, facing, autoLevel, manual, gimbalOn, gimbalMode, gimbalStrength });
  settingsRef.current = { orient, facing, autoLevel, manual, gimbalOn, gimbalMode, gimbalStrength };
  frameBoxRef.current = frameBox;
  joyRef.current = joy;
  fsModeRef.current = fsMode;
  sensorStatusRef.current = sensorStatus;
  fsRef.current = isFs;
  overlayVisibleRef.current = overlayVisible;
  camStatusRef.current = camStatus;

  // Persist settings (choice survives reopening where storage allows).
  useEffect(() => {
    try {
      localStorage.setItem(SHARED_LANG_KEY, lang);
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({ lang, orient, mode, facing, autoLevel, grid, manual, gimbalOn, gimbalMode, gimbalStrength } satisfies Settings),
      );
    } catch {
      /* session-only host; Help says so */
    }
  }, [lang, orient, mode, facing, autoLevel, grid, manual, gimbalOn, gimbalMode, gimbalStrength]);

  // Canvas size follows ONLY the user's choice (and source size at camera
  // start). Device rotation never resizes it; recording locks the choice.
  useEffect(() => {
    if (recordingRef.current) return;
    const d = outputDims(orient, sourceLongRef.current);
    setDims(d);
    const canvas = canvasRef.current;
    if (canvas && (canvas.width !== d.width || canvas.height !== d.height)) {
      canvas.width = d.width;
      canvas.height = d.height;
    }
  }, [orient, camStatus]);

  // Letterbox: largest frame of the chosen aspect inside the viewfinder area.
  useEffect(() => {
    const el = frameWrapRef.current;
    if (!el) return;
    const update = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (cw <= 0 || ch <= 0) return;
      stageSizeRef.current = { w: cw, h: ch };
      // Full screen: frame touches the limiting stage edges exactly.
      // Normal mode keeps the 12px letterbox padding on each side.
      const availW = isFs ? cw : cw - 24;
      const availH = isFs ? ch : ch - 24;
      const aspect = orient === "portrait" ? 9 / 16 : 16 / 9;
      let w = availW;
      let h = w / aspect;
      if (h > availH) {
        h = availH;
        w = h * aspect;
      }
      setFrameBox({ w: Math.floor(w), h: Math.floor(h) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [orient, isFs]);

  // Level sensor: listen always; iOS needs the explicit permission button.
  useEffect(() => {
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      rawOrientRef.current = { alpha: e.alpha, beta: e.beta, gamma: e.gamma, at: Date.now() };
      const phi = (phiFromBetaGamma(e.beta, e.gamma) * Math.PI) / 180;
      const vx = Math.sin(phi);
      const vy = Math.cos(phi);
      const prev = phiVecRef.current;
      const a = prev ? 0.18 : 1; // low-pass smoothing on the unit vector
      phiVecRef.current = {
        x: prev ? prev.x + (vx - prev.x) * a : vx,
        y: prev ? prev.y + (vy - prev.y) * a : vy,
        at: Date.now(),
      };
      setSensorStatus((s) => (s === "granted" ? s : "granted"));
    };
    window.addEventListener("deviceorientation", onOrient);
    const timer = window.setTimeout(() => {
      // iOS Safari fires no events until requestPermission is granted;
      // that is "not enabled yet", not "unavailable" — keep prompting.
      const needsPermission =
        typeof (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown })
          ?.requestPermission === "function";
      if (!needsPermission) {
        setSensorStatus((s) => (s === "unknown" ? "unavailable" : s));
      }
    }, 2500);
    return () => {
      window.removeEventListener("deviceorientation", onOrient);
      window.clearTimeout(timer);
    };
  }, []);

  const requestSensor = useCallback(async () => {
    const DOE = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };
    if (typeof DOE?.requestPermission === "function") {
      try {
        const res = await DOE.requestPermission();
        setSensorStatus(res === "granted" ? "granted" : "denied");
      } catch {
        setSensorStatus("denied");
      }
    } else {
      setSensorStatus(phiVecRef.current ? "granted" : "unavailable");
    }
  }, []);

  // Draw loop: every animation frame, (1) rotate the viewfinder frame
  // itself so its edges stay level with gravity, (2) step the simulated
  // gimbal, (3) draw the stream into the fixed canvas with exactly one
  // level correction. Frame rotation is CSS-only, so the saved pixels are
  // never double-corrected and preview framing is true WYSIWYG.
  useEffect(() => {
    let raf = 0;
    let lastTiltPush = 0;
    let lastNow = performance.now();
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const nowMs = performance.now();
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastNow) / 1000));
      lastNow = nowMs;
      const s = settingsRef.current;
      const vec = phiVecRef.current;
      const phi =
        vec && Date.now() - vec.at < 2000
          ? (Math.atan2(vec.x, vec.y) * 180) / Math.PI
          : null;
      const pagePortrait = window.innerHeight >= window.innerWidth;
      const screenAngle =
        typeof screen !== "undefined" && screen.orientation ? screen.orientation.angle : null;
      const corr = computeCorrection({
        phiDeg: phi,
        pagePortrait,
        screenAngleDeg: screenAngle,
        autoLevel: s.autoLevel,
        manualDeg: s.manual,
        prevPageQuadrant: pageQuadrantRef.current,
        prevFrameDeg: frameDegRef.current,
        prevCorrectionDeg: correctionDegRef.current,
      });
      pageQuadrantRef.current = corr.pageQuadrantDeg;
      frameDegRef.current = corr.frameStateDeg;
      correctionDegRef.current = corr.correctionStateDeg;

      // (1) Real-time level frame: continuous unwrapped roll (never flips
      // at 45 degrees), rotate + scale-to-fit, direct DOM write every
      // frame (no React re-render, no steppy jumps).
      const frameEl = frameElRef.current;
      if (frameEl) {
        const rot = corr.frameDeg;
        const stage = stageSizeRef.current;
        const fb = frameBoxRef.current;
        const fitMargin = fsRef.current ? 0 : 24;
        const scale = fitScale(fb.w, fb.h, Math.max(0, stage.w - fitMargin), Math.max(0, stage.h - fitMargin), rot);
        frameEl.style.transform = `rotate(${rot}deg) scale(${scale})`;
      }

      // (2) Simulated gimbal step.
      const cropTarget = s.gimbalOn ? cropFractionForStrength(s.gimbalStrength / 100) : 1;
      cropCurRef.current += (cropTarget - cropCurRef.current) * (1 - Math.exp(-dt / 0.12));
      const crop = cropCurRef.current;
      const raw = rawOrientRef.current;
      const azEl =
        raw && Date.now() - raw.at < 2000 ? forwardAzEl(raw.alpha, raw.beta, raw.gamma) : null;
      const margin = marginFraction(crop);
      const fovX = s.orient === "portrait" ? 50 : 75;
      const fovY = s.orient === "portrait" ? 75 : 50;
      const stepped = stepGimbal(gimbalStateRef.current, {
        enabled: s.gimbalOn,
        mode: s.gimbalMode,
        strength01: s.gimbalStrength / 100,
        azDeg: azEl ? azEl.azDeg : null,
        elDeg: azEl ? azEl.elDeg : null,
        maxDegX: margin * fovX,
        maxDegY: margin * fovY,
        joyX: joyRef.current.x,
        joyY: joyRef.current.y,
        facingSign: s.facing === "user" ? -1 : 1,
        dtSec: dt,
      });
      gimbalStateRef.current = stepped.state;
      const dot = indicatorDotRef.current;
      if (dot) {
        dot.style.left = `${50 + stepped.totalX * 42}%`;
        dot.style.top = `${50 + stepped.totalY * 42}%`;
      }

      if (nowMs - lastTiltPush > 120) {
        lastTiltPush = nowMs;
        setTilt(corr.tiltDeg);
      }

      // (3) Canvas draw.
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const last = lastStreamDimsRef.current;
      if (last && (last.w !== vw || last.h !== vh)) {
        // Stream swapped orientation (fast flip): keep the last good frame
        // briefly instead of flashing black or sideways. Canvas untouched.
        freezeUntilRef.current = performance.now() + 280;
      }
      lastStreamDimsRef.current = { w: vw, h: vh };
      if (performance.now() < freezeUntilRef.current) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const W = canvas.width;
      const H = canvas.height;
      const scale = coverScale(vw, vh, W, H, corr.correctionDeg) / crop;
      const shiftX = (stepped.totalX * W * margin * 0.95) || 0;
      const shiftY = (stepped.totalY * H * margin * 0.95) || 0;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2 + shiftX, H / 2 + shiftY);
      ctx.rotate((corr.correctionDeg * Math.PI) / 180);
      // Front camera: mirror so the saved file matches the preview.
      ctx.scale(s.facing === "user" ? -scale : scale, scale);
      ctx.drawImage(video, -vw / 2, -vh / 2, vw, vh);
      ctx.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    micRef.current?.getTracks().forEach((tr) => tr.stop());
    micRef.current = null;
  }, []);

  const startCamera = useCallback(
    async (face: Facing) => {
      // iOS Safari: motion events never fire until requestPermission is
      // granted from a user tap. Ask inside this tap (same pattern as
      // hk-peak-identifier) so the frame starts moving right away;
      // denial still starts the camera, frame stays screen-aligned.
      const needsPermission =
        typeof (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown })
          ?.requestPermission === "function";
      if (
        needsPermission &&
        (sensorStatusRef.current === "unknown" || sensorStatusRef.current === "unavailable")
      ) {
        await requestSensor();
      }
      setCamStatus("requesting");
      setCamError("");
      try {
        stopTracks();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: face },
            width: { ideal: 1920 },
            height: { ideal: 1920 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        });
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        const track = stream.getVideoTracks()[0];
        if (track) {
          const c = (track.getCapabilities?.() ?? {}) as Record<string, unknown>;
          const zoom = c["zoom"] as { min: number; max: number } | undefined;
          setCaps({ torch: c["torch"] === true, zoom: zoom ?? null });
          setTorchOn(false);
          const settings = track.getSettings();
          if (settings.width && settings.height) {
            sourceLongRef.current = Math.max(settings.width, settings.height);
          }
        }
        setCamStatus("on");
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || name === "SecurityError") setCamStatus("denied");
        else if (name === "NotFoundError" || name === "OverconstrainedError") setCamStatus("none");
        else {
          setCamStatus("error");
          setCamError(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [stopTracks, requestSensor],
  );

  const stopCamera = useCallback(() => {
    stopTracks();
    if (videoRef.current) videoRef.current.srcObject = null;
    lastStreamDimsRef.current = null;
    setCamStatus("idle");
    setTilt(null);
  }, [stopTracks]);

  useEffect(() => () => stopTracks(), [stopTracks]);

  const fileName = useCallback(
    (kind: Mode, o: OrientChoice, ext: string) => {
      const base =
        kind === "photo"
          ? o === "portrait"
            ? t.filePortraitPhoto
            : t.fileLandscapePhoto
          : o === "portrait"
            ? t.filePortraitVideo
            : t.fileLandscapeVideo;
      return `${base}-${stamp()}.${ext}`;
    },
    [t],
  );

  const addCapture = useCallback((cap: Omit<Capture, "id" | "url">) => {
    const url = URL.createObjectURL(cap.blob);
    setCaptures((prev) => [{ ...cap, id: captureIdRef.current++, url }, ...prev]);
  }, []);

  const takePhoto = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || camStatus !== "on") return;
    setFlash(true);
    window.setTimeout(() => setFlash(false), 160);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        addCapture({
          kind: "photo",
          blob,
          name: fileName("photo", orient, "jpg"),
          orient,
          width: canvas.width,
          height: canvas.height,
          mime: "image/jpeg",
        });
        setNotice(`${t.savedPhoto} · ${canvas.width}×${canvas.height}`);
      },
      "image/jpeg",
      0.92,
    );
  }, [addCapture, camStatus, fileName, orient, t]);

  const startRecording = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || camStatus !== "on" || recordingRef.current) return;
    setMicNotice("");
    let mic: MediaStream | null = null;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      micRef.current = mic;
      setMicNotice(t.micOn);
    } catch {
      setMicNotice(t.micDenied);
    }
    const canvasStream = canvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks(), ...(mic ? mic.getAudioTracks() : [])];
    const combined = new MediaStream(tracks);
    const mimeCandidates = [
      "video/mp4;codecs=avc1.640028,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const mime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const rec = new MediaRecorder(combined, {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 12_000_000,
    });
    chunksRef.current = [];
    const recOrient = orient;
    const recW = canvas.width;
    const recH = canvas.height;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      const type = rec.mimeType || mime || "video/webm";
      const blob = new Blob(chunksRef.current, { type });
      const ext = type.includes("mp4") ? "mp4" : "webm";
      addCapture({
        kind: "video",
        blob,
        name: fileName("video", recOrient, ext),
        orient: recOrient,
        width: recW,
        height: recH,
        mime: type,
      });
      setNotice(`${t.savedVideo} · ${recW}×${recH} · ${t.formatNote(ext.toUpperCase())}`);
      micRef.current?.getTracks().forEach((tr) => tr.stop());
      micRef.current = null;
      recordingRef.current = false;
      setRecording(false);
    };
    recorderRef.current = rec;
    recordingRef.current = true;
    setRecording(true);
    setRecSecs(0);
    rec.start(250);
  }, [addCapture, camStatus, fileName, orient, t]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }, []);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => setRecSecs((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  const shareCapture = useCallback(
    async (cap: Capture) => {
      const file = new File([cap.blob], cap.name, { type: cap.mime });
      const nav = navigator as Navigator & {
        canShare?: (d: { files: File[] }) => boolean;
      };
      if (nav.canShare?.({ files: [file] }) && typeof nav.share === "function") {
        setNotice(t.shareOpening);
        try {
          await nav.share({ files: [file] });
          setNotice(t.shareDone);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            setNotice(t.shareCancelled);
            return;
          }
          setNotice(t.shareFailed);
        }
      }
      const a = document.createElement("a");
      a.href = cap.url;
      a.download = cap.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setNotice(t.downloaded);
    },
    [t],
  );

  const deleteCapture = useCallback((cap: Capture) => {
    URL.revokeObjectURL(cap.url);
    setCaptures((prev) => prev.filter((c) => c.id !== cap.id));
    setSelectedId((id) => (id === cap.id ? null : id));
  }, []);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setNotice(t.torchUnsupported);
    }
  }, [torchOn, t]);

  const applyZoom = useCallback(async (v: number) => {
    setZoomVal(v);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: v } as MediaTrackConstraintSet],
      });
    } catch {
      /* zoom unsupported at runtime; slider only shows when capability exists */
    }
  }, []);

  const resetGimbalRef = useCallback(() => {
    gimbalStateRef.current = { ...gimbalStateRef.current, refAzDeg: null, refElDeg: null };
  }, []);
  const recenterGimbal = useCallback(() => {
    gimbalStateRef.current = {
      ...gimbalStateRef.current,
      refAzDeg: null,
      refElDeg: null,
      manualX: 0,
      manualY: 0,
    };
  }, []);
  const joyPointer = useCallback((e: React.PointerEvent<HTMLDivElement>, active: boolean) => {
    if (!active) {
      setJoy({ x: 0, y: 0 });
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    let dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    let dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    setJoy({ x: dx, y: dy });
  }, []);


  // ---- Full-screen viewfinder -------------------------------------------
  // Native element fullscreen where it exists; on absence/throw/rejection
  // (expected in the iOS webview) an in-app immersive mode fills the whole
  // app viewport instead. The button never silently does nothing, and the
  // overlay badge says which mode engaged. Entering/leaving only changes
  // layout classes: the video/canvas nodes, stream, sensor, gimbal state
  // and any ongoing recording are untouched.
  const scheduleOverlayHide = useCallback(() => {
    if (overlayTimerRef.current !== null) window.clearTimeout(overlayTimerRef.current);
    overlayTimerRef.current = window.setTimeout(() => {
      // Never auto-hide under a finger on the joystick, or while the
      // camera start / permission / error UI needs the controls.
      if (joyActiveRef.current || camStatusRef.current !== "on") {
        scheduleOverlayHide();
        return;
      }
      setOverlayVisible(false);
    }, 3000);
  }, []);
  const showOverlay = useCallback(() => {
    setOverlayVisible(true);
    scheduleOverlayHide();
  }, [scheduleOverlayHide]);

  const restoreAfterFs = useCallback(() => {
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    if (overlayTimerRef.current !== null) window.clearTimeout(overlayTimerRef.current);
    requestAnimationFrame(() => {
      window.scrollTo(0, pageScrollRef.current);
      if (asideRef.current) asideRef.current.scrollTop = asideScrollRef.current;
    });
  }, []);

  const enterFs = useCallback(async () => {
    if (fsModeRef.current !== "off") return;
    pageScrollRef.current = window.scrollY;
    if (asideRef.current) asideScrollRef.current = asideRef.current.scrollTop;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    let mode: FsMode = "immersive";
    const el = rootRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const req = el?.requestFullscreen ?? el?.webkitRequestFullscreen;
    if (el && req && document.fullscreenEnabled !== false) {
      try {
        await req.call(el);
        const doc = document as Document & { webkitFullscreenElement?: Element | null };
        if (document.fullscreenElement || doc.webkitFullscreenElement) mode = "native";
      } catch {
        mode = "immersive";
      }
    }
    setFsMode(mode);
    setOverlayVisible(true);
    scheduleOverlayHide();
  }, [scheduleOverlayHide]);

  const exitFs = useCallback(async () => {
    if (fsModeRef.current === "off") return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen)
        await doc.webkitExitFullscreen();
    } catch {
      /* still leave immersive layout below */
    }
    setFsMode("off");
    restoreAfterFs();
  }, [restoreAfterFs]);

  // Native fullscreen can also end via system gesture / Esc.
  useEffect(() => {
    const onChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      if (
        fsModeRef.current === "native" &&
        !document.fullscreenElement &&
        !doc.webkitFullscreenElement
      ) {
        setFsMode("off");
        restoreAfterFs();
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, [restoreAfterFs]);

  // Camera becoming ready inside full screen starts the auto-hide clock;
  // permission/error states keep the overlay up (scheduleOverlayHide
  // re-checks camStatus before hiding).
  useEffect(() => {
    if (isFs) showOverlay();
  }, [isFs, camStatus, showOverlay]);

  useEffect(
    () => () => {
      if (overlayTimerRef.current !== null) window.clearTimeout(overlayTimerRef.current);
      if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    },
    [],
  );

  // Tap handling on the stage: double-tap toggles full screen; in full
  // screen a single tap toggles the overlay (delayed briefly so a second
  // tap can claim it as a double-tap). Taps on controls never count.
  const stageTap = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest("button, input, a, [role='slider']")) return;
      const now = Date.now();
      if (now - lastTapRef.current < 350) {
        lastTapRef.current = 0;
        if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
        if (fsModeRef.current === "off") void enterFs();
        else void exitFs();
        return;
      }
      lastTapRef.current = now;
      if (fsModeRef.current !== "off") {
        if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = window.setTimeout(() => {
          if (overlayVisibleRef.current) {
            if (overlayTimerRef.current !== null) window.clearTimeout(overlayTimerRef.current);
            setOverlayVisible(false);
          } else {
            showOverlay();
          }
        }, 360);
      }
    },
    [enterFs, exitFs, showOverlay],
  );

  const selected = captures.find((c) => c.id === selectedId) ?? null;
  const isLevel = tilt !== null && Math.abs(tilt) <= 1;
  const orientLabel = orient === "portrait" ? `${t.portrait} 9:16` : `${t.landscape} 16:9`;
  const gimbalModeLabel =
    gimbalMode === "lock" ? t.lockMode : gimbalMode === "follow" ? t.followMode : t.fpvMode;
  const cropPct = Math.round(cropFractionForStrength(gimbalStrength / 100) * 100);
  const sensorNeedsButton =
    sensorStatus === "denied" ||
    sensorStatus === "unavailable" ||
    (sensorStatus === "unknown" &&
      typeof (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown })
        ?.requestPermission === "function");
  // Prominent stage pill while iOS motion permission is ungranted: the
  // panel button sits below the fold, so without this the frame simply
  // never moves and nothing on screen explains why.
  const sensorPillVisible =
    sensorStatus !== "granted" &&
    typeof (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown })
      ?.requestPermission === "function";

  const chip = (active: boolean) =>
    `flex items-center gap-1.5 rounded-full border px-3 py-2 text-sm font-medium ${
      active
        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
    } disabled:opacity-40`;
  const seg = (active: boolean) =>
    `flex items-center justify-center gap-2 rounded-xl border font-semibold ${
      active
        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
    } disabled:opacity-40`;
  const corner = "pointer-events-none absolute z-10 h-7 w-7 border-[var(--accent)]";


  const renderJoystick = (sizeClass: string, knobOffset: number) => (
    <div
      role="slider"
      tabIndex={0}
      aria-label={t.joystick}
      aria-valuetext={`${Math.round(joy.x * 100)}, ${Math.round(joy.y * 100)}`}
      className={`relative ${sizeClass} shrink-0 touch-none rounded-full border border-white/25 bg-black/50`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        joyActiveRef.current = true;
        joyPointer(e, true);
      }}
      onPointerMove={(e) => {
        if (e.buttons > 0) joyPointer(e, true);
      }}
      onPointerUp={(e) => {
        joyActiveRef.current = false;
        joyPointer(e, false);
        if (fsRef.current) showOverlay();
      }}
      onPointerCancel={(e) => {
        joyActiveRef.current = false;
        joyPointer(e, false);
        if (fsRef.current) showOverlay();
      }}
      onKeyDown={(e) => {
        const step = 0.15;
        const g = gimbalStateRef.current;
        if (e.key === "ArrowRight") g.manualX = Math.min(1, g.manualX + step);
        else if (e.key === "ArrowLeft") g.manualX = Math.max(-1, g.manualX - step);
        else if (e.key === "ArrowDown") g.manualY = Math.min(1, g.manualY + step);
        else if (e.key === "ArrowUp") g.manualY = Math.max(-1, g.manualY - step);
        else return;
        e.preventDefault();
      }}
    >
      <div className="absolute left-1/2 top-2 h-[calc(100%-16px)] w-px bg-white/15" />
      <div className="absolute left-2 top-1/2 h-px w-[calc(100%-16px)] bg-white/15" />
      <div
        className="absolute left-1/2 top-1/2 h-10 w-10 rounded-full border border-[var(--accent)]/70 bg-black/60"
        style={{
          transform: `translate(calc(-50% + ${joy.x * knobOffset}px), calc(-50% + ${joy.y * knobOffset}px))`,
        }}
      />
    </div>
  );

  return (
    <div
      ref={rootRef}
      className={isFs ? "fixed inset-0 z-40 flex h-dvh flex-col bg-black text-[var(--text)]" : "flex h-dvh flex-col bg-[var(--bg)] text-[var(--text)]"}
    >
      <video ref={videoRef} playsInline muted className="hidden" aria-hidden="true" />

      {!isFs && (
      <header className="flex items-center gap-2 px-3 pb-1 pt-safe">
        <span className="text-xs font-medium tabular-nums text-[var(--dim)]">{VERSION}</span>
        <span className="flex items-center gap-1 text-xs text-[var(--dim)]">
          {facing === "user" ? t.front : t.rear}
        </span>
        <div className="flex-1" />
        <div
          className="flex overflow-hidden rounded-full border border-[var(--border)]"
          role="group"
          aria-label="Language / 語言"
        >
          <button
            type="button"
            aria-label="切換中文"
            onClick={() => setLang("zh")}
            className={`px-3 py-1.5 text-sm font-semibold ${lang === "zh" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)]"}`}
          >
            中文
          </button>
          <button
            type="button"
            aria-label="Switch to English"
            onClick={() => setLang("en")}
            className={`flex items-center gap-1 px-3 py-1.5 text-sm font-semibold ${lang === "en" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)]"}`}
          >
            <Languages size={14} />
            EN
          </button>
        </div>
        <button
          type="button"
          aria-label={t.help}
          onClick={() => setHelpOpen(true)}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]"
        >
          <Info size={18} />
        </button>
      </header>
      )}

      <div className="flex min-h-0 flex-1 flex-col landscape:flex-row">
        {/* Viewfinder: the locked frame itself. Shape, border, corner marks
            and badge never change with device rotation — only the dark
            letterbox around it does. */}
        <section
          ref={frameWrapRef}
          onClick={stageTap}
          className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black ${isFs ? "p-0" : "p-3"}`}
          aria-label={orientLabel}
        >
          <div
            ref={frameElRef}
            className="relative shrink-0 border-2 border-white/90 bg-black shadow-[0_0_0_1px_rgba(52,211,153,0.5),0_10px_40px_rgba(0,0,0,0.7)] will-change-transform"
            style={{ width: frameBox.w, height: frameBox.h }}
          >
            <span className={`${corner} -left-1 -top-1 border-l-4 border-t-4`} />
            <span className={`${corner} -right-1 -top-1 border-r-4 border-t-4`} />
            <span className={`${corner} -bottom-1 -left-1 border-b-4 border-l-4`} />
            <span className={`${corner} -bottom-1 -right-1 border-b-4 border-r-4`} />

            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full bg-black" />

            {grid && camStatus === "on" && (
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                <div className="absolute bottom-0 left-1/3 top-0 w-px bg-white/25" />
                <div className="absolute bottom-0 left-2/3 top-0 w-px bg-white/25" />
                <div className="absolute left-0 right-0 top-1/3 h-px bg-white/25" />
                <div className="absolute left-0 right-0 top-2/3 h-px bg-white/25" />
              </div>
            )}

            {camStatus === "on" && tilt !== null && (
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                <div
                  className={`absolute left-[18%] right-[18%] top-1/2 h-0.5 rounded ${isLevel ? "bg-[var(--accent)]" : "bg-amber-300"}`}
                  style={{ transform: `rotate(${autoLevel ? 0 : tilt}deg)` }}
                />
                <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80" />
                <div
                  className={`absolute left-1/2 top-[calc(50%+14px)] -translate-x-1/2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold tabular-nums ${isLevel ? "text-[var(--accent)]" : "text-amber-200"}`}
                >
                  {isLevel ? `${t.level} 0°` : `${t.tilt} ${Math.abs(tilt).toFixed(0)}°`}
                </div>
              </div>
            )}

            <div className="absolute left-2 top-2 z-20 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--accent)]/70 bg-black/75 px-3 py-1.5 text-sm font-bold text-[var(--accent)]">
              <Lock size={15} />
              {orientLabel} · {t.locked}
              {frameBox.w >= 230 && (
                <span className="text-xs font-medium tabular-nums text-white/70">
                  {dims.width}×{dims.height}
                </span>
              )}
            </div>

            <div className="absolute left-2 top-[54px] z-20 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/25 bg-black/70 px-3 py-1 text-xs font-bold text-white/90">
              <Crosshair size={13} />
              {gimbalOn ? `${t.gimbal} · ${gimbalModeLabel}` : t.gimbalOff}
            </div>

            <div
              className="pointer-events-none absolute bottom-2 right-2 z-20 h-9 w-12 rounded-md border border-white/40 bg-black/45"
              aria-hidden="true"
            >
              <div className="absolute left-1/2 top-0 h-full w-px bg-white/20" />
              <div className="absolute left-0 top-1/2 h-px w-full bg-white/20" />
              <span
                ref={indicatorDotRef}
                className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)]"
                style={{ left: "50%", top: "50%" }}
              />
            </div>

            {recording && (
              <div className="absolute right-2 top-2 z-20 flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1.5 text-sm font-bold tabular-nums text-white">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--record)]" />
                {fmtTimer(recSecs)}
              </div>
            )}

            {flash && <div className="pointer-events-none absolute inset-0 z-30 bg-white" />}

            {camStatus !== "on" && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/70 px-5 pb-4 pt-16 text-center">
                <Camera size={40} className="text-[var(--dim)]" />
                <p className="max-w-[260px] text-sm leading-relaxed">
                  {camStatus === "denied"
                    ? t.camDenied
                    : camStatus === "none"
                      ? t.camNone
                      : camStatus === "error"
                        ? `${t.camError}: ${camError}`
                        : camStatus === "requesting"
                          ? t.camRequesting
                          : t.camIdle}
                </p>
                <button
                  type="button"
                  onClick={() => void startCamera(facing)}
                  disabled={camStatus === "requesting"}
                  className="whitespace-nowrap rounded-full bg-[var(--accent)] px-6 py-3 text-base font-bold text-[var(--on-accent)] disabled:opacity-50"
                >
                  {camStatus === "idle" || camStatus === "requesting" ? t.startCamera : t.retry}
                </button>
              </div>
            )}
          </div>

          {!isFs && (
            <button
              type="button"
              aria-label={t.fullScreen}
              onClick={() => void enterFs()}
              className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/30 bg-black/70 px-3.5 py-2.5 text-sm font-bold text-white backdrop-blur"
            >
              <Maximize size={16} />
              {t.fullScreen}
            </button>
          )}

          {sensorPillVisible && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void requestSensor();
              }}
              className={`absolute z-50 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--accent)] px-3.5 py-2.5 text-sm font-bold text-[var(--on-accent)] shadow-[0_4px_16px_rgba(0,0,0,0.55)] ${
                isFs
                  ? "left-1/2 top-[calc(env(safe-area-inset-top,0px)+60px)] -translate-x-1/2"
                  : "bottom-3 right-3"
              }`}
            >
              <Gauge size={16} />
              {t.enableSensor}
            </button>
          )}

          {isFs && (
            <div
              className="pointer-events-none absolute inset-0 z-40 flex flex-col justify-between"
              style={{
                paddingTop: "max(12px, env(safe-area-inset-top))",
                paddingBottom: "max(16px, env(safe-area-inset-bottom))",
                paddingLeft: "max(12px, env(safe-area-inset-left))",
                paddingRight: "max(12px, env(safe-area-inset-right))",
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--accent)]/60 bg-black/70 px-3 py-1.5 text-xs font-bold text-[var(--accent)] backdrop-blur transition-opacity duration-300 ${overlayVisible ? "opacity-100" : "opacity-0"}`}
                  role="status"
                >
                  <Maximize size={13} />
                  {fsMode === "native" ? t.fsNative : t.fsImmersive}
                </span>
                <button
                  type="button"
                  aria-label={t.exitFullScreen}
                  onClick={() => void exitFs()}
                  className={`pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/35 bg-black/75 font-bold text-white backdrop-blur transition-all duration-300 ${overlayVisible ? "px-3.5 py-2.5 text-sm opacity-100" : "px-2.5 py-1.5 text-xs opacity-70"}`}
                >
                  <Minimize size={overlayVisible ? 16 : 13} />
                  {t.exitFullScreen}
                </button>
              </div>

              <div
                onPointerDownCapture={showOverlay}
                className={`pointer-events-auto rounded-2xl border border-white/15 bg-black/45 p-2.5 backdrop-blur transition-opacity duration-300 ${overlayVisible ? "opacity-100" : "pointer-events-none opacity-0"}`}
                aria-hidden={!overlayVisible}
              >
                <div className="flex flex-wrap items-center justify-center gap-1 pb-2">
                  <button
                    type="button"
                    disabled={recording}
                    aria-pressed={orient === "portrait"}
                    onClick={() => setOrient("portrait")}
                    className={`flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1.5 text-[13px] font-semibold disabled:opacity-40 ${orient === "portrait" ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-white/30 bg-black/50 text-white"}`}
                  >
                    <RectangleVertical size={16} />
                    {t.portrait} 9:16
                  </button>
                  <button
                    type="button"
                    disabled={recording}
                    aria-pressed={orient === "landscape"}
                    onClick={() => setOrient("landscape")}
                    className={`flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1.5 text-[13px] font-semibold disabled:opacity-40 ${orient === "landscape" ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-white/30 bg-black/50 text-white"}`}
                  >
                    <RectangleHorizontal size={16} />
                    {t.landscape} 16:9
                  </button>
                  <button
                    type="button"
                    disabled={recording}
                    aria-pressed={mode === "photo"}
                    onClick={() => setMode("photo")}
                    className={`flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1.5 text-[13px] font-semibold disabled:opacity-40 ${mode === "photo" ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-white/30 bg-black/50 text-white"}`}
                  >
                    <Camera size={16} />
                    {t.photo}
                  </button>
                  <button
                    type="button"
                    disabled={recording}
                    aria-pressed={mode === "video"}
                    onClick={() => setMode("video")}
                    className={`flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1.5 text-[13px] font-semibold disabled:opacity-40 ${mode === "video" ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-white/30 bg-black/50 text-white"}`}
                  >
                    <Video size={16} />
                    {t.video}
                  </button>
                </div>
                <div className="flex items-end justify-between gap-2">
                  <div className="flex flex-col items-center gap-1.5">
                    {renderJoystick("h-20 w-20 landscape:h-16 landscape:w-16", 22)}
                    <button
                      type="button"
                      onClick={recenterGimbal}
                      className="whitespace-nowrap rounded-full border border-white/30 bg-black/50 px-3 py-1 text-xs font-semibold text-white"
                    >
                      {t.recenter}
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label={mode === "photo" ? t.shutter : recording ? t.stopRec : t.startRec}
                    disabled={camStatus !== "on"}
                    onClick={() =>
                      mode === "photo" ? takePhoto() : recording ? stopRecording() : void startRecording()
                    }
                    className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full border-4 border-white bg-transparent disabled:opacity-40 landscape:h-16 landscape:w-16"
                  >
                    {mode === "photo" ? (
                      <span className="h-14 w-14 rounded-full bg-white landscape:h-12 landscape:w-12" />
                    ) : recording ? (
                      <Square size={30} className="fill-[var(--record)] text-[var(--record)]" />
                    ) : (
                      <span className="h-14 w-14 rounded-full bg-[var(--record)] landscape:h-12 landscape:w-12" />
                    )}
                  </button>
                  <div className="flex w-20 flex-col items-center gap-1.5 landscape:w-16">
                    <button
                      type="button"
                      aria-label={t.switchCamera}
                      disabled={recording}
                      onClick={() => {
                        const next: Facing = facing === "environment" ? "user" : "environment";
                        setFacing(next);
                        resetGimbalRef();
                        if (camStatus === "on") void startCamera(next);
                      }}
                      className="flex h-12 w-12 items-center justify-center rounded-full border border-white/30 bg-black/50 text-white disabled:opacity-40"
                    >
                      <SwitchCamera size={22} />
                    </button>
                    <span className="whitespace-nowrap text-xs font-medium text-white/80">
                      {facing === "user" ? t.front : t.rear}
                    </span>
                    {recording && (
                      <span className="flex items-center gap-1 whitespace-nowrap text-xs font-bold tabular-nums text-white">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--record)]" />
                        {fmtTimer(recSecs)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Controls */}
        {!isFs && (
        <aside
          ref={asideRef}
          onScroll={(e) => {
            asideScrollRef.current = e.currentTarget.scrollTop;
          }}
          className="flex max-h-[46dvh] shrink-0 flex-col gap-2 overflow-y-auto px-3 pb-safe pt-2 landscape:max-h-none landscape:w-64 landscape:pb-3"
        >
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={orientLabel}>
            <button
              type="button"
              disabled={recording}
              aria-pressed={orient === "portrait"}
              onClick={() => setOrient("portrait")}
              className={`${seg(orient === "portrait")} h-12 text-base`}
            >
              <RectangleVertical size={22} />
              {t.portrait} 9:16
            </button>
            <button
              type="button"
              disabled={recording}
              aria-pressed={orient === "landscape"}
              onClick={() => setOrient("landscape")}
              className={`${seg(orient === "landscape")} h-12 text-base`}
            >
              <RectangleHorizontal size={22} />
              {t.landscape} 16:9
            </button>
          </div>
          {recording && <p className="text-xs leading-relaxed text-amber-200">{t.recordingLocked}</p>}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={recording}
              aria-pressed={mode === "photo"}
              onClick={() => setMode("photo")}
              className={`${seg(mode === "photo")} h-10`}
            >
              <Camera size={18} />
              {t.photo}
            </button>
            <button
              type="button"
              disabled={recording}
              aria-pressed={mode === "video"}
              onClick={() => setMode("video")}
              className={`${seg(mode === "video")} h-10`}
            >
              <Video size={18} />
              {t.video}
            </button>
          </div>

          <div className="flex items-center justify-between px-1 py-1">
            <button
              type="button"
              aria-label={t.captures}
              disabled={captures.length === 0}
              onClick={() => captures[0] && setSelectedId(captures[0].id)}
              className="h-12 w-12 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] disabled:opacity-40"
            >
              {captures[0] ? (
                captures[0].kind === "photo" ? (
                  <img src={captures[0].url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <video src={captures[0].url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                )
              ) : (
                <span className="flex h-full w-full items-center justify-center text-[var(--dim)]">
                  <Camera size={20} />
                </span>
              )}
            </button>

            <button
              type="button"
              aria-label={mode === "photo" ? t.shutter : recording ? t.stopRec : t.startRec}
              disabled={camStatus !== "on"}
              onClick={() =>
                mode === "photo" ? takePhoto() : recording ? stopRecording() : void startRecording()
              }
              className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-white bg-transparent disabled:opacity-40"
            >
              {mode === "photo" ? (
                <span className="h-14 w-14 rounded-full bg-white" />
              ) : recording ? (
                <Square size={30} className="fill-[var(--record)] text-[var(--record)]" />
              ) : (
                <span className="h-14 w-14 rounded-full bg-[var(--record)]" />
              )}
            </button>

            <button
              type="button"
              aria-label={t.switchCamera}
              disabled={recording}
              onClick={() => {
                const next: Facing = facing === "environment" ? "user" : "environment";
                setFacing(next);
                resetGimbalRef();
                if (camStatus === "on") void startCamera(next);
              }}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] disabled:opacity-40"
            >
              <SwitchCamera size={22} />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={autoLevel}
              onClick={() => setAutoLevel((v) => !v)}
              className={chip(autoLevel)}
            >
              <Gauge size={16} />
              {t.autoLevel}
            </button>
            <button
              type="button"
              aria-pressed={grid}
              onClick={() => setGrid((v) => !v)}
              className={chip(grid)}
            >
              <LayoutGrid size={16} />
              {t.grid}
            </button>
            {caps.torch && camStatus === "on" && (
              <button
                type="button"
                aria-pressed={torchOn}
                onClick={() => void toggleTorch()}
                className={chip(torchOn)}
              >
                <Flashlight size={16} />
                {t.torch}
              </button>
            )}
            <button
              type="button"
              onClick={() => setManual((m) => (m + 90) % 360)}
              className={chip(manual !== 0)}
            >
              <RotateCw size={16} />
              {t.correction}
              {manual !== 0 && <span className="tabular-nums">{manual}°</span>}
            </button>
            {manual !== 0 && (
              <button type="button" onClick={() => setManual(0)} className={chip(false)}>
                {t.correctionReset}
              </button>
            )}
            {camStatus === "on" && (
              <button
                type="button"
                disabled={recording}
                onClick={stopCamera}
                className={chip(false)}
              >
                <Power size={16} />
                {t.stopCamera}
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={gimbalOn}
                onClick={() => {
                  setGimbalOn((v) => !v);
                  resetGimbalRef();
                }}
                className={chip(gimbalOn)}
              >
                <Crosshair size={16} />
                {t.gimbal}
              </button>
              <button type="button" onClick={recenterGimbal} className={chip(false)}>
                {t.recenter}
              </button>
              <span className="text-xs text-[var(--dim)]">
                {gimbalOn ? t.fovNote(cropPct) : t.gimbalOffNote}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label={t.gimbal}>
              {(
                [
                  ["lock", t.lockMode],
                  ["follow", t.followMode],
                  ["fpv", t.fpvMode],
                ] as [GimbalMode, string][]
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  disabled={!gimbalOn}
                  aria-pressed={gimbalMode === m}
                  onClick={() => {
                    setGimbalMode(m);
                    resetGimbalRef();
                  }}
                  className={`${seg(gimbalMode === m)} h-10`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-[var(--dim)]">
              {t.strength}
              <input
                type="range"
                aria-label={t.strength}
                min={20}
                max={100}
                step={5}
                value={gimbalStrength}
                disabled={!gimbalOn}
                onChange={(e) => setGimbalStrength(Number(e.target.value))}
                className="flex-1"
              />
              <span className="tabular-nums">{gimbalStrength}%</span>
            </label>
            <div className="flex items-center gap-3">
              {renderJoystick("h-24 w-24", 28)}
              <div className="flex min-w-0 flex-col gap-1 text-xs leading-relaxed text-[var(--dim)]">
                <p>
                  {sensorStatus === "granted" && tilt !== null
                    ? autoLevel
                      ? t.frameLevel(Math.abs(tilt).toFixed(0))
                      : t.frameFollowPhone
                    : t.frameScreenAligned}
                </p>
                {gimbalOn && sensorStatus !== "granted" && (
                  <p className="text-amber-200">{t.gimbalNeedsSensor}</p>
                )}
              </div>
            </div>
          </div>

          {camStatus === "on" && caps.zoom && (
            <label className="flex items-center gap-2 text-sm text-[var(--dim)]">
              {t.zoom}
              <input
                type="range"
                aria-label={t.zoom}
                min={caps.zoom.min}
                max={caps.zoom.max}
                step={0.1}
                value={zoomVal}
                onChange={(e) => void applyZoom(Number(e.target.value))}
                className="flex-1"
              />
              <span className="tabular-nums">{zoomVal.toFixed(1)}×</span>
            </label>
          )}
          {camStatus === "on" && (!caps.torch || !caps.zoom) && (
            <p className="text-xs text-[var(--dim)]">
              {!caps.torch && t.torchUnsupported}
              {!caps.torch && !caps.zoom && " · "}
              {!caps.zoom && t.zoomUnsupported}
            </p>
          )}

          {sensorNeedsButton && (
            <button
              type="button"
              onClick={requestSensor}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-base font-bold text-[var(--on-accent)]"
            >
              <Gauge size={18} />
              {t.enableSensor}
            </button>
          )}
          <p className="text-xs leading-relaxed text-[var(--dim)]">
            {sensorStatus === "granted"
              ? t.sensorOn
              : sensorStatus === "denied"
                ? t.sensorDenied
                : sensorStatus === "unavailable"
                  ? t.sensorUnavailable
                  : t.sensorUnknown}
          </p>
          {micNotice && (
            <p className="flex items-center gap-1.5 text-xs text-amber-200">
              <MicOff size={14} />
              {micNotice}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm font-medium text-[var(--accent)]">
              {notice}
            </p>
          )}

          <div>
            <p className="pb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
              {t.captures}
            </p>
            {captures.length === 0 ? (
              <p className="text-sm text-[var(--dim)]">{t.noCaptures}</p>
            ) : (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {captures.map((cap) => (
                  <button
                    key={cap.id}
                    type="button"
                    aria-label={`${cap.name} ${cap.width}×${cap.height}`}
                    onClick={() => setSelectedId(cap.id)}
                    className={`relative h-16 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] ${
                      cap.orient === "portrait" ? "w-9" : "w-24"
                    }`}
                  >
                    {cap.kind === "photo" ? (
                      <img src={cap.url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <video src={cap.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    )}
                    <span className="absolute bottom-0.5 left-0.5 rounded bg-black/70 px-1 text-[10px] font-bold text-white">
                      {cap.kind === "photo" ? t.photo : t.video}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
        )}
      </div>

      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center">
          <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[var(--surface)] p-5">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-lg font-bold">{t.helpTitle}</h2>
              <button
                type="button"
                aria-label={t.close}
                onClick={() => setHelpOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex flex-col gap-3 text-sm leading-relaxed">
              {t.helpBody.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {!initial.storageOk && <p className="text-amber-200">{t.storageSession}</p>}
              <p className="text-xs tabular-nums text-[var(--dim)]">{VERSION}</p>
            </div>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 sm:items-center">
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between pb-3">
              <p className="min-w-0 truncate text-sm font-semibold">{selected.name}</p>
              <button
                type="button"
                aria-label={t.close}
                onClick={() => setSelectedId(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)]"
              >
                <X size={18} />
              </button>
            </div>
            {selected.kind === "photo" ? (
              <img
                src={selected.url}
                alt={selected.name}
                className="max-h-[60dvh] w-full rounded-lg bg-black object-contain"
              />
            ) : (
              <video
                src={selected.url}
                controls
                playsInline
                className="max-h-[60dvh] w-full rounded-lg bg-black object-contain"
              />
            )}
            <p className="py-2 text-sm tabular-nums text-[var(--dim)]">
              {selected.orient === "portrait" ? `${t.portrait} 9:16` : `${t.landscape} 16:9`} ·{" "}
              {selected.width}×{selected.height} · {t.formatNote(selected.mime.split(";")[0] ?? "")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void shareCapture(selected)}
                className="flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2.5 font-bold text-[var(--on-accent)]"
              >
                <Share2 size={17} />
                {t.shareSave}
              </button>
              <a
                href={selected.url}
                download={selected.name}
                className="flex items-center gap-1.5 rounded-full border border-[var(--border)] px-4 py-2.5 font-semibold"
              >
                <Download size={17} />
                {t.download}
              </a>
              <button
                type="button"
                onClick={() => deleteCapture(selected)}
                className="flex items-center gap-1.5 rounded-full border border-[var(--border)] px-4 py-2.5 font-semibold text-red-300"
              >
                <Trash2 size={17} />
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
