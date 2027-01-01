# 方向鎖定相機 · Orientation Lock Camera

**▶ 開啟 App / Open the app: https://dixonary-muse.github.io/orientation-lock-camera/**

揀直式 9:16 或橫式 16:9，viewfinder 框形同輸出尺寸就鎖定：電話點拎、轉得幾快、錄影中途轉向都唔會變，成個框即時跟住地平線保持水平，另有數碼模擬雲台同全螢幕。唔使安裝，手機瀏覽器直接開就用得；亦可以安裝做 PWA。版本 v20270101a。

Pick portrait 9:16 or landscape 16:9 and the viewfinder frame and output size stay locked: however the phone is held, however fast it flips, even rotating mid-recording, nothing changes — the whole frame counter-rotates in real time to stay level with the horizon, with a digital simulated gimbal and full screen. No installation needed; it can also be installed as a PWA. Version v20270101a.

呢個 GitHub 版係 Muse 版 v2026.12.31-4 嘅原樣移植：介面、版面、viewfinder、控制、文字、預設值（格線開、雲台強度 70%）同水平／雲台數學完全一樣，唔係重新實作。分別只限平台層面：PWA manifest／圖示、CSP／referrer、service worker、安全區間距、localStorage 儲存同 GitHub 版本號格式。應 Dixon 要求跟足 Muse 版，呢個 app 冇加小／中／大字體掣。

This GitHub version is an identical port of the Muse version v2026.12.31-4: same UI, layout, viewfinder, controls, strings, defaults (grid on, gimbal strength 70%) and level/gimbal math — not a reimplementation. The only differences are platform-level: PWA manifest/icons, CSP/referrer, service worker, safe-area padding, localStorage persistence and the GitHub version format. At Dixon's direction to stick with the Muse version, there is no small/medium/large font-size control.

## 功能 · Features

- **方向鎖定**：直式 9:16（1080×1920）或橫式 16:9（1920×1080，鏡頭解像度較低時按比例縮細）；viewfinder 係白框加翡翠綠角標同「直式 9:16 · 已鎖定 1080×1920」徽章，一眼睇到打橫定打直；選擇同設定記喺裝置，錄影期間方向／模式／鏡頭鎖定
- **水平框**：成個框連徽章、格線（預設開）、水平線（連傾斜角度）即時反向旋轉同地平線平行，慢慢傾過 45° 去到 90° 都係連續同一個方向轉，唔會突然反向跳；自動水平可關，另有方向校正 +90°；感應器會自動開始聆聽，iPhone 要批權限嗰陣先出現「啟用水平感應器」掣
- **模擬雲台**：數碼雲台預設開、跟隨模式，另有鎖定／FPV、強度滑桿（20–100%，預設 70%，裁切中央約 90%）、虛擬搖桿加回中、框內細 offset 指示盒；強度愈高裁切愈多（100% 時中央約 86%）
- **全螢幕 viewfinder**：取景框左下角「全螢幕」掣或雙擊入／出，原生全螢幕優先、唔支援時自動沉浸模式填滿，overlay 單擊顯示／約 3 秒自動隱藏（退出掣保留），錄影中入／出唔中斷
- **影相／拍片**：前後鏡（前鏡預覽鏡像、儲存同預覽一致）、每次錄影分開要求麥克風（唔俾就靜音並明講，錄完即停咪）、錄影計時、電筒／變焦（支援先出現／有效，唔支援明講）、停止相機
- **已影清單**：所有相片／影片縮圖列，撳入去睇尺寸、格式，可分享／儲存、下載、刪除；檔名跟語言同方向（例如「直式相片-…jpg」）
- **中英文介面**（預設中文）、**使用說明**
- **PWA**：可安裝到主畫面，App 外殼離線可開

- **Orientation lock**: Portrait 9:16 (1080×1920) or Landscape 16:9 (1920×1080, scaled down if the camera resolution is lower); white viewfinder frame with emerald corner marks and a “Portrait 9:16 · Locked 1080×1920” badge; choices/settings are remembered, and orientation/mode/camera lock during recording
- **Level frame**: the whole frame with badges, grid (on by default) and horizon line (with tilt degrees) counter-rotates in real time to stay parallel to the horizon, continuously through 45° toward 90° with no sudden reverse flip; auto-level can be switched off, plus a +90° rotate correction; the sensor listens automatically, with an “Enable level sensor” button only when permission is needed/denied
- **Simulated gimbal**: digital gimbal on by default in Follow mode, plus Lock/FPV, strength slider (20–100%, default 70%, cropping to the central ~90%), virtual joystick with recenter, and a small offset indicator box in the frame; higher strength crops more (~86% at 100%)
- **Full-screen viewfinder**: Full screen pill at the frame's lower-left or double-tap to enter/exit, native full screen first with an immersive fallback, tap-to-toggle overlay auto-hiding after ~3 s (exit pill remains), never interrupting recording
- **Photos/video**: front/rear camera (front preview mirrored, saved file matches preview), microphone requested per recording (silent with a plain notice if denied, mic stopped afterwards), recording timer, torch/zoom only where supported (and it says so when not), Stop camera
- **Captures list**: thumbnail strip of all photos/videos; tap for dimensions and format, share/save, download, delete; filenames follow language and orientation (e.g. “portrait-photo-….jpg”)
- **Chinese/English UI** (Chinese by default), **Help guide**
- **PWA**: installable to the home screen; the app shell opens offline

## 使用 · How to use

1. 開啟連結，揀直式或橫式，撳「開啟相機」允許相機權限
2. iPhone 會要求動作感應權限嗰陣，撳「啟用水平感應器」允許，個框就會即時跟住地平線轉，雲台亦會運作
3. 影相或者拍片；想畫面大啲就撳「全螢幕」或者雙擊 viewfinder
4. 喺「已影」清單撳入相／片，用分享表存入相簿／檔案

1. Open the link, pick portrait or landscape, tap Start camera and allow camera access
2. When iPhone asks for motion access, tap “Enable level sensor” so the frame follows the horizon and the gimbal works
3. Take photos or record video; tap Full screen or double-tap the viewfinder for a bigger frame
4. Open a capture from the Captured list and save via the share sheet to Photos/Files

## 私隱 · Privacy

所有嘢都喺你部裝置處理：相機畫面、相片同影片唔會上載，呢個 app 唔連任何外部伺服器。設定只存喺瀏覽器 localStorage，key 係 `orientation-lock-camera:v2`（新 key：舊版 v20261231a 嘅設定唔會帶過嚟，預設值回復 Muse 版嘅格線開、雲台強度 70%）；語言選擇另存共用 key `dixonary-lang`，同其他 Dixonary GitHub 小工具共用，其他設定唔會影響同一域名嘅其他 app。

Everything is processed on your device: camera frames, photos and video are never uploaded, and this app contacts no external server. Settings live only in browser localStorage under `orientation-lock-camera:v2` (a new key: settings from the earlier v20261231a build do not carry over, so defaults return to the Muse version's grid on and gimbal strength 70%); the language choice is also stored under the shared `dixonary-lang` key for the other Dixonary GitHub mini apps, while other settings leave sibling apps untouched.

## 誠實限制 · Honest limits

- **模擬雲台係數碼裁切，唔係真雲台**：修正約 ±4–6°，視野較窄；轉得太勁超出邊距畫面就跟返電話；行路上下彈跳消唔晒；好快嘅震動因感應延遲仍會見到
- **大角度傾斜裁切較多**：傾得越斜，為保持水平同唔出黑邊，裁切越多、視野越窄；取景係中央裁切，電話方向同揀定方向唔同時視野較窄
- **冇感應權限就冇水平／雲台修正**：個框會跟住螢幕方向，app 會明講，唔會假郁；搖桿照用得
- **全螢幕藏唔到狀態列**：iPhone Safari／主畫面 app 多數用沉浸模式填滿頁面範圍，狀態列仍然喺度；徽章會標明用緊邊種模式
- **電筒／變焦**要裝置同瀏覽器支援先有效；**錄影格式**跟裝置，支援 MP4 用 MP4，唔支援用 WebM 並會喺檔名標明
- 加入主畫面：如果之前加過舊捷徑，請先刪除再重新加入，先會用新圖示同全螢幕模式

- **The simulated gimbal is a digital crop, not a real gimbal**: about ±4–6° of correction with a narrower field of view; beyond the margin the view follows the phone; walking bounce cannot be fully removed; very fast shakes still show due to sensor latency
- **Large tilt angles crop more**: the further you tilt, the heavier the crop to stay level with no black corners; framing is a centre crop, so the field of view is narrower when the phone's orientation differs from the chosen one
- **No motion permission, no levelling/gimbal correction**: the frame follows the screen and the app says so plainly; the joystick still works
- **Full screen cannot hide the status bar**: on iPhone Safari / the Home Screen app it usually falls back to immersive mode filling the page area, with a badge naming the mode
- **Torch/zoom** need device/browser support; **recording format** follows the device (MP4 where supported, otherwise WebM, labelled in the filename)
- Add to Home Screen: if you added an old shortcut before, delete it and re-add so the new icon and standalone mode apply

## 發布結構 · Publishing structure

- `main` 分支係 minified 版，GitHub Pages 由 `main` 根目錄發布；`source` 分支係可讀原始碼，兩邊同步
- 可讀原始碼喺 `src/`（`App.tsx`、`levelMath.ts`、`main.tsx`、`theme.css`、`build.mjs`），係 Muse 版 client code 原樣移植；`src/build.mjs` 用 Bun 打包成可讀嘅 `assets/app.js` 同 `assets/style.css`，`minify_github.py` 再 minify 入 dist 發布 `main`（`src/` 只喺 `source` 分支）
- Service worker 只清自己 `orientation-lock-camera-` 開頭嘅舊 cache，唔會影響同一域名嘅其他 app

- The `main` branch is minified and published by GitHub Pages from its root; the `source` branch carries the readable code, kept in sync
- Readable source lives in `src/` (`App.tsx`, `levelMath.ts`, `main.tsx`, `theme.css`, `build.mjs`), ported verbatim from the Muse version's client code; `src/build.mjs` bundles it with Bun into readable `assets/app.js` and `assets/style.css`, and `minify_github.py` minifies those into the dist published to `main` (`src/` ships only on the `source` branch)
- The service worker deletes only its own `orientation-lock-camera-` caches, never sibling apps' shells on the shared origin
