# UI motion

This change adds presentation behavior only. Existing forms, callbacks, fetching,
authentication, and database code keep their current behavior.

- `src/styles/motion.css`: shared timing, easing, distance and scale settings in `:root`.
  Use milliseconds for duration variables. Defaults: modal 420ms, card 460ms,
  stagger 80ms, desktop rise 22px, mobile/tablet starting scale 1.04.
- `src/utils/motion.js`: shared native Web Animations and IntersectionObserver utility.
  Card targets are listed in `CARDS`; scroll surfaces are listed in `SURFACES`.
- `src/components/MotionEffects.jsx`, mounted once in `src/main.jsx`, registers
  current and subsequently mounted surfaces, handles nested scrolling, and cleans
  up observers and listeners. Each card reveals once per DOM element, so ordinary
  React rerenders do not replay it. Newly mounted cards can enter again.
- `src/components/Dialog.jsx` starts the shared morph after native `showModal()`.
  Clicks and keyboard activation identify the trigger; unavailable origins use a
  centered scale/fade. Small-screen sheets enter from below.

On close, React unmounts immediately and native focus restoration runs as before.
An inert, accessibility-hidden copy supplies the 420ms visual exit. It has no IDs,
open-dialog status, React handlers or live toasts, and is removed when motion ends.
Manual popovers keep the copy in the browser top layer where available; older
browsers use a fixed overlay. Live video/canvas contents are not retained in copies.
Dialog morphs use a separate ease-in-out curve so they accelerate and settle gently.
Closing during an entrance continues the current backdrop opacity without a dark flash.

At widths up to 1023px or with a coarse primary pointer and no hover (touch tablets),
cards start slightly enlarged and zoom out from scale 1.04 to 1 when they first appear.
Fine-pointer desktop views keep the existing upward entrance. Scrolling reveals
offscreen cards once without blurring text or resizing cards already seen.
Dialog contents and navigation stay unaffected. Browsers without IntersectionObserver
show cards immediately. Reduced motion shows content immediately without animations.

## Verification

- `node --test scripts/test-motion.mjs`: trigger geometry, centered fallback and sheets.
- `node scripts/test-motion-browser.mjs`: headless Chromium presentation fixture,
  actual Dialog behavior, card visibility/stagger/replay, focus, form submit, Escape,
  responsive sheets, mobile/tablet zoom entrances and reduced motion. No API or database required.
  Set `CHROME_PATH` for another Chromium installation; optionally set `MOTION_SHOTS`
  to a screenshot directory. Otherwise screenshots go to a temporary test profile.
- `npm run build`: production bundle.

Physical iOS/Android performance and authenticated end-to-end workflows still need
device testing. Keep `--motion-card-scale` subtle so entrances do not distract from
reading or clip content at narrow screen widths.
