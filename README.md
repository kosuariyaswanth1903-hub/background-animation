# Robot face and eye tracking

Open `index.html` in a browser to see it.

## Files
- `index.html`: the canvas and page styles
- `robot.js`: tracking logic and WebGL shader
- `textures.js`: encoded images (large; do not open or edit)

## Keep this behaviour
- Both eyes move together; the face follows slightly later.
- The background does not move.
- Touch devices stay neutral and centred.
- `prefers-reduced-motion` is respected.
- Clicks and scrolling are not blocked.
- Without WebGL, the still photo is shown.

## Tuning (in robot.js)
`MAX_X`, `MAX_Y` (eyes), `HEAD_X`, `HEAD_Y` (face), `SMOOTHING`, `HEAD_SMOOTHING`.
The shader works in 1024 x 1024 image coordinates, so keep the canvas square and uncropped unless you also update the cursor mapping in `aim()`.
