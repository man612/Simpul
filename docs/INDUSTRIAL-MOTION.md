# Industrial Soft / motion refinement

Preserves Langkah's warm paper background, black/white action roles, Poppins/Geist typography, semantic status colors, dock, segmented controls, and 64 local 3D-rendered WebP assets. Existing project and location architecture and PostgreSQL are unchanged.

## Visual decisions
- Steel #263C48 for resume banner and calculated result, four toned entry points for project, location, toolbox, library. Category tones come from original system IDs, not random decoration. Dark variants use explicit backgrounds and light foregrounds.
- Error/status colors separate from category tones. Neutral cards, inset surfaces and opaque navigation avoid excessive blur or gradients.
- Real equipment illustrations stay in AssetArt, functional Lucide icons remain for controls. No generated image service or external image dependency.

## Motion architecture
- useSheetMotion.ts uses Web Animations API transform/opacity, reads the current presentation transform before cancellation, and reverses from the actual frame. Independent scrim, no CSS keyframe competing with pointer movement. Reduced-motion support.
- Sheet drag is batched into one requestAnimationFrame write, preserves the release offset, handles pointer/touch cancellation and samples release velocity. Drag strip waits for entrance completion.
- Viewport pan/zoom writes transform directly per frame without React rendering on pointer events. Mouse scroll batches writes and commits last offset. No duplicate page reveal animation. Large select lists reveal in batches of 60 with search, avoid unnecessary layout measurement. Active pill skips identical geometry.
- No hardcoded 60 FPS timer. 120 Hz needs <=8.33 ms/frame including browser work; actual refresh is controlled by the device, WebView, thermal state, and OS. Desktop headless rAF measurements are diagnostic and cannot certify physical Android 120 FPS. Height animation for content resize remains a layout operation.
- References: https://motion.dev/docs/performance ; https://web.dev/articles/animations-guide ; https://web.dev/articles/rendering-performance ; https://atlassian.design/foundations/color/ ; https://developer.android.com/codelabs/m3-design-theming .
- The historical check ran against local :4290. The current command is `npm run test:legacy -- industrial-motion-test.cjs` after the build. It runs with an isolated synthetic workspace. See [Development](DEVELOPMENT.md).
- Local-only backup/diagnostic data, secrets and compiled outputs excluded from Git and container context. Private repo man612/Simpul.

## Verification
Build image localhost/simpul:industrial-grip succeeded. UI functional checks passed at 320x568, 390x844 and 1280x900 (desktop rerun waits for entrance animation before grabbing). Reduced motion passed; 64 WebP assets served. Chromium headless software rendering: 390px pan rAF median 16.7ms/p95 16.8ms; detail close median 16.8ms/p95 50.2ms; editor median 83.6ms/p95 83.7ms. Initial project navigation had a 434.8ms rAF gap. These are not 120Hz validation; frame stalls remain. Android physical test and APK build not performed. Full logs and screenshots local only.
