# Full-plan muscle animation contract

Pure JavaScript ES modules. Each family file exports a dictionary (`upperMotions`, `lowerMotions`, `recoveryMotions`) keyed by the animation ID without its `anatomy:` prefix.

Each entry is `{duration: 4, muscles: '中文目标肌群', highlights: ['chest'], view: 'angle'|'side'|'front'|'back', sample: (seconds) => pose}`. Seconds are modulo duration. Use smooth periodic transitions; for static stretches, demonstrate entry, hold and controlled release with a hold covering most of cycle. All sample() data must be finite and deterministic. Export helper `motions` allowed but dictionary must named above.

Coordinates are WORLD in metres: +Y up, +Z body's front, +X subject's LEFT. Standing 1.8 m athlete, pelvis/root `[0,0.94,-0.026]`, hip joints about x±.082,y.88,z-.01; shoulders x±.19,y1.445,z-.045; upper arm length .302, forearm .262; thigh .380, shin .425. Feet point +Z. IK will preserve lengths and clamp unreachable targets; design anatomically reachable poses.

Pose fields, all optional (omitted = reset to neutral every frame):
```
{
 root:[x,y,z], // world pelvis bone head
 rootRotation:[xDegrees,yDegrees,zDegrees], // world Euler delta, XYZ
 spine:[x,y,z], chest:[x,y,z], neck:[x,y,z], head:[x,y,z], // absolute directions, normalized by rig
 arms:{ L:{wrist:[x,y,z],pole:[x,y,z],hand:[x,y,z],twist:degrees}, R:{...} },
 legs:{ L:{ankle:[x,y,z],pole:[x,y,z],foot:[x,y,z]}, R:{...} },
 props:[...],
}
```
`pole` is a world point towards which the ELBOW/KNEE should bend. `wrist` targets hand bone head (grip is approximately 0.072m further along hand direction). `hand` and `foot` are absolute directions (default hand follows forearm, foot=[0,0,1]); `twist` rolls hand around its axis. Root rotations reposition hip offsets while torso directions control spinal bend. Default spine/chest/neck/head=[0,1,0]. Default wrists±.35,.90,0; elbow poles±.42,1.14,.30. Default ankles±.09,.075,0; knee poles±.09,.5,.6. Never scale bones or whole body.

Props are original procedural equipment, identified by stable `id` within each motion. Common material strings: 'graphite','metal','orange','mat','blue'. General shapes:
- `{id,type:'box',size:[x,y,z],position:[x,y,z],rotation:[degX,degY,degZ],material:'graphite'}` (rounded corners)
- `{id,type:'cylinder',radius:.04,length:.3,position,rotation,material}` cylinder local axis Y
- `{id,type:'sphere',radius:.1,position,material}`
- `{id,type:'line',from:[x,y,z]|'gripL'|'gripR'|'wristL'|'wristR'|'ankleL'|'ankleR',to:...,radius:.008,material:'orange'}` dynamically stretches cylinder exactly between endpoints; elastic bands/rods
- `{id,type:'dumbbell',hand:'L'|'R',size:.8}` attaches centered at grip with rod perpendicular to forearm by default; use `axis:[x,y,z]` for absolute rod direction, `offset:[x,y,z]` optional
- All ordinary shapes may use `position:'gripL'` etc, optional `offset:[x,y,z]` added after named position.
- Props may include `visible:false` for inactive stages. No external URLs/textures/assets.
- For bench/step/bar/door/wall/mat/ab wheel/foam roller, combine boxes, cylinders and line descriptors using stable IDs. Define physically supporting surfaces explicitly. Roll/throw/carry props must follow contact points, not float.
- `highlights` uses coarse regions ['shoulders','chest','back','biceps','triceps','forearms','abs','glutes','quads','hamstrings','calves','hips']; these highlight corresponding source-anatomy regions. Rest may use []. Describe target region, not claim isolated activation.

Use front/side views appropriate to instruction. Keep max body+props scene roughly within x±1.5, y0..2.4, z±1.6. No misleading substitute motion. For compounds (foamRollSequence), explicitly show each prescribed body region in separate timed phases.

Validation: sample every frame must be finite, loop continuous, distinct movements, feet and props contact plausible. Run the rig and visual checks in docs/MOTION.md.
