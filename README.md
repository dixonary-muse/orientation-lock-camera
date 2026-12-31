# 方向鎖定相機 · Orientation Lock Camera

**▶ 開啟 App / Open the app: https://dixonary-muse.github.io/orientation-lock-camera/**

揀直式 9:16 或橫式 16:9，viewfinder 框形同輸出尺寸就鎖定：電話點拎、轉得幾快、錄影中途轉向都唔會變，成個框即時跟住地平線保持水平，另有數碼模擬雲台同全螢幕。唔使安裝，手機瀏覽器直接開就用得；亦可以安裝做 PWA。版本 v20261231a。

Pick portrait 9:16 or landscape 16:9 and the viewfinder frame and output size stay locked: however the phone is held, however fast it flips, even rotating mid-recording, nothing changes — the whole frame counter-rotates in real time to stay level with the horizon, with a digital simulated gimbal and full screen. No installation needed; it can also be installed as a PWA. Version v20261231a.

## 功能 · Features

- **方向鎖定**：直式 9:16（相片／影片 1080×1920）或橫式 16:9（1920×1080，鏡頭解像度較低時按比例縮細）；viewfinder 係明顯框線加「已鎖定」徽章，一眼睇到打橫定打直；選擇同設定記喺裝置，錄影期間方向／模式／前後鏡鎖定
- **水平框**：成個框連徽章、格線、水平線（連傾斜角度）即時反向旋轉同地平線平行，慢慢傾過 45° 去到 90° 都係連續同一個方向轉，唔會突然反向跳；自動水平可關，另有方向校正 +90°
- **模擬雲台**：數碼雲台預設開、跟隨模式，另有鎖定／FPV、強度滑桿、虛擬搖桿加回中、框內 offset 指示點；裁切中央約 86% 預留邊距做 pan／tilt 平滑
- **全螢幕 viewfinder**：「全螢幕」掣或雙擊入／出，原生全螢幕優先、唔支援時自動沉浸模式填滿，半透明 overlay 單擊顯示／約 3 秒自動隱藏，錄影中入／出唔中斷
- **影相／拍片**：前後鏡（前鏡預覽鏡像、儲存同預覽一致）、麥克風分開要求權限（唔俾就靜音並明講）、錄影計時、格線、電筒／變焦（支援先有效，唔支援明講）、停止相機
- **儲存**：分享表優先（存入相簿／檔案），下載同長按預覽做後備；檔名跟語言同方向
- **中英文介面**（預設中文）、**字體大小**小／中／大、**使用說明**
- **PWA**：可安裝到主畫面，App 外殼離線可開

- **Orientation lock**: Portrait 9:16 (1080×1920) or Landscape 16:9 (1920×1080, scaled down if the camera resolution is lower); a clearly outlined viewfinder with a “Locked” badge shows the locked orientation at a glance; choices/settings are remembered, and orientation/mode/camera lock during recording
- **Level frame**: the whole frame with badge, grid and horizon line (with tilt degrees) counter-rotates in real time to stay parallel to the horizon, continuously through 45° toward 90° with no sudden reverse flip; auto-level can be switched off, plus a +90° rotate correction
- **Simulated gimbal**: digital gimbal on by default in Follow mode, plus Lock/FPV, strength slider, virtual joystick with recenter, and an offset indicator; crops to roughly the central 86% to reserve pan/tilt margin
- **Full-screen viewfinder**: Full screen button or double-tap to enter/exit, native full screen first with an immersive fallback, translucent overlay that tap-toggles and auto-hides after ~3 s, never interrupting recording
- **Photos/video**: front/rear camera (front preview mirrored, saved file matches preview), microphone requested separately (silent recording with a plain notice if denied), recording timer, grid, torch/zoom only where supported (and it says so when not), Stop camera
- **Saving**: share sheet first (Photos/Files), download and long-press preview as fallbacks; filenames follow language and orientation
- **Chinese/English UI** (Chinese by default), **font size** small/medium/large, **Help guide**
- **PWA**: installable to the home screen; the app shell opens offline

## 使用 · How to use

1. 開啟連結，揀直式或橫式，撳「開啟相機」允許相機權限
2. 撳「啟用水平感應」允許動作感應，個框就會即時跟住地平線轉，雲台亦會運作
3. 影相或者拍片；想畫面大啲就撳「全螢幕」或者雙擊 viewfinder
4. 儲存時用分享表存入相簿／檔案

1. Open the link, pick portrait or landscape, tap Start camera and allow camera access
2. Tap “Enable motion sensor” and allow motion access so the frame follows the horizon and the gimbal works
3. Take photos or record video; tap Full screen or double-tap the viewfinder for a bigger frame
4. Save via the share sheet to Photos/Files

## 私隱 · Privacy

所有嘢都喺你部裝置處理：相機畫面、相片同影片唔會上載，呢個 app 唔連任何外部伺服器、冇第三方程式庫。設定只存喺瀏覽器 localStorage（key 以 `orientation-lock-camera-` 開頭，唔會影響同一域名嘅其他 app）。

Everything is processed on your device: camera frames, photos and video are never uploaded, and this app contacts no external server and loads no third-party libraries. Settings live only in browser localStorage under `orientation-lock-camera-` keys, so sibling apps on the same origin are untouched.

## 誠實限制 · Honest limits

- **模擬雲台係數碼裁切，唔係真雲台**：修正約 ±4–6°，視野較窄（中央約 86%）；轉得太勁超出邊距畫面就跟返電話；行路上下彈跳消唔晒；好快嘅震動因感應延遲仍會見到
- **大角度傾斜裁切較多**：傾得越斜，為保持水平同唔出黑邊，裁切越多、視野越窄
- **冇感應權限就冇水平／雲台修正**：個框會跟住螢幕方向，app 會明講，唔會假郁；搖桿照用得
- **全螢幕藏唔到狀態列**：iPhone Safari／app 內瀏覽器多數用沉浸模式填滿頁面範圍，狀態列仍然喺度；徽章會標明用緊邊種模式
- **電筒／變焦**要裝置同瀏覽器支援先有效；**錄影格式**跟裝置，支援 MP4 用 MP4，唔支援用 WebM 並會喺檔名標明
- 加入主畫面：如果之前加過舊捷徑，請先刪除再重新加入，先會用新圖示同全螢幕模式

- **The simulated gimbal is a digital crop, not a real gimbal**: about ±4–6° of correction with a narrower field of view (central ~86%); beyond the margin the view follows the phone; walking bounce cannot be fully removed; very fast shakes still show due to sensor latency
- **Large tilt angles crop more**: the further you tilt, the heavier the crop to stay level with no black corners
- **No motion permission, no levelling/gimbal correction**: the frame follows the screen and the app says so plainly; the joystick still works
- **Full screen cannot hide the status bar**: on iPhone Safari/in-app browsers it usually falls back to immersive mode filling the page area, with a badge naming the mode
- **Torch/zoom** need device/browser support; **recording format** follows the device (MP4 where supported, otherwise WebM, labelled in the filename)
- Add to Home Screen: if you added an old shortcut before, delete it and re-add so the new icon and standalone mode apply

## 發布結構 · Publishing structure

- `main` 分支係 minified 版，GitHub Pages 由 `main` 根目錄發布；`source` 分支係可讀原始碼，兩邊同步
- 檔案：`index.html`、`assets/style.css`、`assets/app.js`、`assets/favicon.svg`、`assets/icons/`、`manifest.webmanifest`、`sw.js`、`README.md`
- Service worker 只清自己 `orientation-lock-camera-` 開頭嘅舊 cache，唔會影響同一域名嘅其他 app

- The `main` branch is minified and published by GitHub Pages from its root; the `source` branch carries the readable code, kept in sync
- Files: `index.html`, `assets/style.css`, `assets/app.js`, `assets/favicon.svg`, `assets/icons/`, `manifest.webmanifest`, `sw.js`, `README.md`
- The service worker deletes only its own `orientation-lock-camera-` caches, never sibling apps' shells on the shared origin
