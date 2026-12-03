# UI / UX contract — Langkah × Industrial Soft

Preserve actual Langkah/TREK-derived components, AGPL notices, Poppins and Geist Sans typography. Evolve Simpul's visual system deliberately; never discard identity to imitate a reference app. Use existing MSheet, SheetFrame, MGlassBar, MIconBtn, MSegmented, AnimatedSelect and motion adapters where appropriate. Consolidate duplicate CSS overrides into semantic tokens and components in incremental tested changes.

## Palette and visual hierarchy
| Role | Light | Dark (existing target variants) |
|---|---|---|
| Warm paper | #F3F2EF | near-black base per Langkah |
| Raised porcelain | #FAFAF8 | #191920 |
| Primary action/ink | #101013 | light ink/action per Langkah |
| Muted text | #68686F | accessible light gray |
| Steel hero/results | #263C48 | #263C48 |
| Steel foreground | #F7F5EF / #D2DFE4 | same |
| Project | #DFE9EF / #354E60 | #253842 / #BBD7E8 |
| Location | #E0EBE4 / #365C49 | #253A31 / #B9D9C6 |
| Tools | #EFE5D5 / #634F36 | #41372B / #E7D0AD |
| Library | #EAE4F1 / #56436D | #382F46 / #DCCBEF |
| Fault | #F7E2E2 / #922E39 | #42282E / #F1B3BA |

Use semantic tokens (surface, action, status, category, selected, focus, error), not arbitrary hex in feature JSX. Keep existing status colors and system categories: CCTV #477AB8, LAN #398768, PABX #7966AC, nurse #A65A91, fire #CB584C, access #526B9C, audio #9B7941, GPS #46849A, computer #666E79, other #74746D. A fire category is not a fault. Media colors in wiring/topology separate from system color. Always label/icon, not color alone. Recheck contrast for actual pairings (WCAG AA normal text 4.5:1; large text 3:1; relevant non-text 3:1); do not claim compliance without audit.

Visual balance starting heuristic 65% neutral, 25% toned surfaces, 10% emphatic accents, not a rigid quota. One strong hero, useful grouping, varied hierarchy, consistent aligned spacing/radii, limited borders. Avoid AI-slop gradients, neon, glow, fake glass, repeated nested cards, random color, placeholder graphics and excessive badges. Cover is real location photo when available, otherwise explicitly labeled procedural building illustration. No fake building details.

## Assets and icons
64 existing WebP assets in public/equipment, asset catalog and procedural geometry are intentional identity. Preserve recognizable CCTV dome/bullet/turret/PTZ, network devices, panels, tools, buildings. Use 3D art for catalog/type choice, covers, tool gallery and selected object; concise technical symbols for dense plan/rack/topology and Lucide for controls (back, close, search, zoom, undo). Keep static optimized WebP in lists (not one WebGL canvas per card). Validate every key/file/delivery; loading fallback visible, failed asset retries known generic, then accessible icon. Differentiate illustrative UI art from dimensioned physical models. New vendor assets require provenance/license.

## Component and interaction rules
- Consistent typography, spacing scale, min hit region ~44–48 CSS px (Android recommends 48dp), icons aligned; compact controls only with adequate hit targets. 320x568, 390x844, 1280x900 plus intermediate widths, landscape/keyboard and text scaling.
- Fixed modal header/footer and central scroll, clear close, title, action hierarchy, safe area/keyboard inset, independent nested overlay/focus, escape/back/outside policy, discard only for actual unsaved changes. Restore focus. No hidden critical action or background interaction. Drag handle visible, click controls not intercepted, pointer cancellation safe.
- Native semantic buttons/labels/radios/listbox, styled custom controls. No generic browser chrome/scrollbars; preserve wheel, touch, keyboard, desktop mouse drag, discoverability of hidden content. Provide non-drag alternatives, prevent selection/scroll conflicts, do not hijack inputs. Label inputs permanently, units/format/help and errors adjacent. Focus first invalid field and expand section; avoid keyboard obscuring it.
- Responsive fields: short choices cards/radio/segmented, long searchable pickers with virtualization, text/number/date specific controls, stepper only meaningful with valid increment; unknown/NA distinct from zero; conditional fields and defaults clearly explained. Fixed footer may be used on complex screen, no forced giant modal.
- Every page has loading, empty, error, offline, conflict and success states as applicable. Keep results readable. Use immediate feedback; avoid toast-only important errors.
- Retain five destinations; mode-specific toolbars, plan canvas gets space; selection inspector gives context/actions without nesting dialogs unnecessarily. Tabs and back preserve state. Global tools/library not locked to project.

## Motion system
Microinteractions communicate cause/effect, selection, continuity, spatial movement. Suggested durations (not standards): press 80–120ms, state 100–160ms, pill 180–260ms, page 160–220ms, enter modal 220–320ms, exit 180–240ms, camera focus 250–400ms. Drag direct, velocity-aware spring with no excessive overshoot. Prefer transform/opacity, one animation owner per element, interrupt from actual presentation transform, single rAF batch per pointer frame, no hardcoded 60 FPS. No costly simultaneous enter/exit DOM, animated blur, mass per-row reveal, competing height layouts. Don't unmount before exit or steal pointer; test rapid reversals and nested overlays. Reduced motion and device capabilities. Smoothness target physical 60/120Hz; measure frame pacing and main thread work; no absolute guarantee.

## QA and design review
Review screenshots/recordings of every affected screen in light/dark, sizes, long labels, empty/error/loading, real data and no data. Test mouse/touch/keyboard/back, zoom, nested modal, rapid interactions, focus, contrast. Design reference: Material 3 semantic surfaces, Atlassian tokens, Apple HIG, GOV.UK forms, Android adaptive navigation; adopt principles not their entire UI. See RESEARCH-AUDIT and DEVELOPMENT.
