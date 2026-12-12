# G1 instrument assets — source record (Inspire FTP)

Binary assets here are exported from the **running project's** robot configuration. Nothing is
downloaded, and no hand geometry is authored by hand.

## Authoritative source

- URDF: `a_sim.paths.G1_URDF` → `g1_29dof_rev_1_0_with_inspire_hand_FTP.urdf`
  SHA256 is stored in `g1-manifest.json` (`source.urdfSha256`) and `g1-source.txt`.
- Assembly: the robot part of `vla_manip.sim.manip_world.build_manip_world()`, reused verbatim —
  `_robot_spec(fingers=True, visual=True)`, `add_d435`, `_add_g1_materials`,
  `_add_wrist_cameras`, `_add_head_camera_optics`, `_add_chest_d455_assembly`.
  Only the robot is built (no office scene).
- Pose: `a_sim/data/stance.json`, left arm `manip_world.LEFT_ARM_LOCK_Q`, right hand
  `manip_env.HAND_OPEN`, left hand closure 0.12. Transforms come from MuJoCo FK (`mj_forward`).
- Geometry: the URDF visual meshes at their own scale; visual geoms only (`group == 1`).
  Wrist D435i housing/fixture/fasteners/cable, head D435i optics and the chest D455 assembly
  come from the same spec, so they sit on the same shoulder–elbow–wrist chain.

## Materials

Material indices follow `manifest.materials` and `MATS` in `g1-viewer.js`:
g1_titanium, g1_carbon, ftp_shell, ftp_tactile, ftp_joint, d435_*, fastener_steel,
d455_chest_*. They mirror `_add_g1_materials` (FTP shell / tactile / joint) and the camera
materials; WebGL shading is simplified, no geometry is invented.

## Files

| file | contents |
| --- | --- |
| `g1-viewer.js` | WebGL orbit renderer, `window.createRoboInstrument(canvas)` (API unchanged) |
| `g1-body.bin` | body, arms, legs, wrist links, chest D455 |
| `g1-head.bin` | `head_link` + head D435i optics |
| `g1-hands.bin` | both Inspire FTP hands (palm, five fingers, force/tactile sensor meshes) + wrist D435i |
| `g1-manifest.json` | sizes, bounds, focus boxes, URDF SHA256, per-side source mesh list |
| `g1-source.txt` | URDF path + SHA256 + left/right source mesh list (incl. force_sensor) |

## Rebuild / verify

```
python3 tools/export_inspire_viewer.py      # rewrites the .bin, manifest, source list
node tools/render_inspire_poster.cjs http://127.0.0.1:8786/Humanoid-Nav/  # Chrome + Playwright
python3 tools/verify_inspire_export.py      # no legacy 3-finger hand, 5 fingers/palm/tactile vs URDF
```

`g1-poster.png` is a full-body still rendered by the same WebGL viewer.
