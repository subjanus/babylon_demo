# Lantern Glen

A browser GPS game for a shared field. Walk with Wick, a small hare with lantern-tipped ears. Drop a block, step off it, and switch between a north-up map, a third-person 3D scene and camera-backed AR.

## Run

Install Node.js 18 or later with npm. Unzip the archive, open a terminal in the `Lantern-Glen` folder, and run:

```sh
npm ci
npm start
```

Open **http://localhost:3000/**. The Node process serves the player, Socket.IO, Babylon.js and all bundled artwork. Dependency installation needs internet access. The game itself can run on a local network. A second browser or device connecting to that same process joins the same world. `PORT` overrides the default port.

## Browser encounter daemon

Open `/god` to host the bear encounter. See [The bear’s clearing](BEAR-ENCOUNTER.md) for the private server cue, QR invitations, turn rules and multiplayer setup.

## Play

Tap **Sound off** in the player header to enable the field tune and encounter sounds. A high chime marks a shared carrot pickup, a cycling call marks each completed bear turn, and a low two-step follows when the bear changes position. Tap **Sound on** to mute. Audio pauses in the background.

- **Practice** starts at the shared anchor with no permission prompts. Use arrow keys or the arrow pad to walk in 1.5 m steps. Drop a block, take a few steps and find it in another view. Tap its map pin or 3D mesh to select it. A nearby player can remove it within 8 m.
- **Map** shows north at the top. The scale bar spans five metres. Contours and vegetation are fictional scenery. Square pins mark dropped blocks. Diamonds mark actor-bound artifacts. Pins beside overlapping avatars have a leader pointing to their actual location.
- **3D** follows Wick. Drag to turn and tilt. The horizon’s N, S, E and W labels, overhead gold sphere, and cyan down marker provide orientation references. The gesture lab is available in Field settings.
- **AR** asks for the rear camera and puts the same 3D objects over the live video. Camera frames stay in the browser. Leaving AR releases the stream. This is the original camera-backed view, with no plane tracking or surface calibration.
- **Quiet** lasts as long as you leave Wick undisturbed. After 12 seconds of foreground inactivity the ears fold, the body settles, and other players see the pose. Walking, interacting or turning a motion-enabled phone wakes Wick. Switching views preserves the pose. A stationary desktop can try it too.
- **GPS and orientation** are independent opt-ins in Field settings. The shared latitude/longitude anchor chooses the field. Each browser measures east/north displacement from its own saved GPS origin for that anchor. To start together with consistent physical alignment, stand at the same place, set the same anchor and enable GPS. Reapplying the anchor captures a new local origin. The player sends the shared anchor, relative position, yaw and rest state. Raw GPS fixes and camera frames stay local.
- The server holds the world in memory. A view switch keeps the socket identity. A page reload or reconnect gives the player a new identity. A server restart clears the field.

## Daemons and extension

Open `/charm` to attach the original textured charm to a player. Open `/alien` to plant or clear a seeded alien landscape. Set your own `CHARM_AUTH_CUE` or `ALIEN_AUTH_CUE` in the server environment before starting it, and enter the matching value in that daemon page. Ordinary play needs neither. The archive contains no authentication cues.

`public/avatar.js` holds Wick's 2D drawing and 3D model/pose factory. The server sends the avatar key in its player snapshot. Both renderers consume the same player and object IDs. The starting source was the Magic Charm AR update patch, supplemented with its earlier landscape page. The player entry page and startup wiring were reconstructed for this standalone build.

## Verification

Tested through `/` with independent Chromium sessions. Checks covered placing and selecting the same block, 3D meshes, switching through Map/3D/AR without a new identity, shared resting/waking, charm attachment, landscape planting, simulated GPS displacement and anchor isolation. A generated local video track exercised live rendering and release, including a late camera response after switching away. Denial and unavailable-WebGL paths remained playable. These checks used browser simulations and desktop software rendering.

## Physical iPhone checklist

Use Safari with a trusted **HTTPS** address for a local or private test server. Plain HTTP on a computer's LAN IP can open practice mode but may disable camera, motion and GPS. Connect a second browser to the same server.

1. In Map, walk with the pad, drop a block and switch to 3D. Confirm both clients see the same block and Wick stays in place. Try portrait and landscape.
2. From the same physical starting spot, set the same shared anchor on both clients, then enable GPS. Walk several metres north or east. Check movement direction, jitter and stationary drift against the map and its five-metre scale.
3. Enable phone orientation. Turn through the cardinal headings, tilt up to the gold marker and down to cyan, then turn the phone sideways. Check touch control again after disabling motion.
4. Enter AR and allow the rear camera. Check image orientation and the placement of an existing block or charm while turning. Return to Map, then background Safari from AR. Check that the camera-use indicator clears.
5. Try each permission denied. Confirm the arrows remain available without GPS, drag works without orientation, and AR returns to 3D without camera access.
6. With the page visible, set the phone down for 12 seconds. Verify the second client sees Wick settle, then see it wake when you pick up and turn the motion-enabled phone.

