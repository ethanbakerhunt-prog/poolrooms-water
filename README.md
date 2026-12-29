# Poolrooms Water

Tap the water to send a ripple across the tiles. Drag to leave a V-shaped wake. Switch underwater while a wave passes to see the reflection change.

**[Download the demo](https://github.com/ethanbakerhunt-prog/poolrooms-water/archive/refs/heads/main.zip)** · [Water shader and input state](water.js) · [Report a problem](https://github.com/ethanbakerhunt-prog/poolrooms-water/issues/new)

![A ripple crosses a tiled pool, the view moves underwater and a wake spreads across the surface.](preview.webp)

## Run it

Extract the ZIP and open **index.html** in a browser with WebGL 2 enabled. No package install, server, account or network connection is needed after downloading. The demo shows a recorded preview if WebGL 2 is unavailable.

| Control | What to try |
| --- | --- |
| Tap the surface or press **Drop** | Send a wave out from one point. Tap again nearby to overlap two waves. |
| Drag or press **Wake** | Move a source across the water and watch the wake fade when it stops. |
| **Surface**, **Overhead**, **Underwater** | Change the camera without restarting the simulation. |
| **Pause** | Freeze time, then change view to inspect a single instant. |
| **Settings** | Adjust depth, surface motion and absorption. **Slope + foam** shows disturbance intensity. **Reflectance** shows the fraction of light reflected at the interface. |

The simulation starts paused if your device requests reduced motion. Press **Resume** to start it. All controls are available as keyboard-focusable buttons and form fields.

## Use the water in your own scene

The surface routines came from the Poolrooms game. This distribution has a separate tiled example room and generates its own texture in JavaScript. The game’s levels, characters and audio are independent of this project.

Include `water.js` as a classic script. It exposes `PoolWater` in browsers and also supports CommonJS. This is the input state for a single frame.

```js
const field = new PoolWater.WaterField();
field.addDrop(0, 1.2, 0.65);       // x, z, strength
field.advance(1 / 60);            // elapsed seconds
field.setWake(0, 0, 1, -0.2, 0.9); // x, z, dx, dz, strength
```

1. Add `PoolWater.glsl` after the fragment shader’s version and precision declarations. The example uses GLSL ES 3.00. Coordinates are metres with Y up and the mean surface at Y = 0.
2. Upload `PoolWater.makeTexture()` once as a 256 × 256 RGBA unsigned-byte texture with repeating wrap, linear filtering and mipmaps. Bind it to `noiseMap`.
3. Call `advance(seconds)` once per simulation step and use `addDrop` for impacts. Supply `setWake` while the source moves. The direction is normalized internally. Call `clear()` to reset the clock and all inputs.
4. Upload the uniforms below. [app.js](app.js) has the complete WebGL setup. [room.js](room.js) traces a reflection and refraction against a simple analytic room. Replace that part with your own scene sampling.

| Uniform | Value |
| --- | --- |
| `clock`, `drift` | `field.time` and a background wave multiplier (start at 1) |
| `countDrops`, `drops[0]` | `field.count` and `field.drops` via `uniform4fv`. Each entry stores x, z, age and strength. |
| `wake`, `wakeDir` | Given `const [x,z,dx,dz,power] = field.wake`, send `(x,z,0,power)` and `(dx,dz)` |

Use `surfaceHeight` for the first correction to the ray intersection and `surfaceNormal` to get the normal, foam and wake shadow. Use `fresnelDielectric` to mix the two rays and `attenuation` to tint transmitted light by distance.

## Limits

This models an analytic water surface. It keeps up to eight damped impulses and one directional wake. A ninth impulse replaces the oldest active impulse. It approximates foam and moving caustics visually. It does not solve volume flow, simulate buoyancy or reflect waves off obstacles. The demo room is a fixed box, so a real game needs its own intersection and shading code.

## Test and contribute

Run `node --test test.cjs` using Node.js 20 or later. The tests cover source lifetimes, time steps, projection, texture generation and demo wiring. They do not require a GPU. To check rendering, try this sequence in a browser.

1. Press **Pause** and switch to **Overhead**. Press **Drop**, pause again, then select **Settings → Slope + foam**. Look for a ring centred on the impact.
2. Press **Wake**. Two trails should follow the source across the basin. Return to **Water** and change the camera to **Underwater**.
3. Press **Reset all**. Confirm that the surface camera and starting settings return.

For a bug report, include the browser and OS, the view, what you did and what you expected. A short recording is useful if it contains no private information. Small pull requests with a reproducible test are welcome.

Released under the [MIT License](LICENSE).
