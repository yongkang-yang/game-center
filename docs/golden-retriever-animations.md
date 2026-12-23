# Golden retriever animation

One model serves every age; `Dog.setState` scales it. Mesh: `assets/garden/blender/golden-retriever-ai.glb`. Skeleton and clips: `games/garden/scripts/golden-clips.mjs`. Rebuild with `bash games/garden/scripts/build-golden.sh` (Node only, about ten seconds).

## Skeleton

- Spine: `golden_body` → `golden_chest` and `golden_rump`; `golden_neck` → `golden_head` → jaw, ears, carry socket; `golden_tail` → `golden_tip`.
- Front leg: `golden_leg` (shoulder), `golden_shin` (elbow), `golden_paw` (wrist). Hind leg: hip, stifle, `golden_knee` (hock), toes.

## Authoring a clip

A pose places the trunk (either `root` and `pitch`, or the heights of the shoulder and hip) and says where each paw stands. Two-bone IK finds the leg angles, so a planted paw does not move while the body shifts over it. Gaits describe one paw's stride; on the ground it travels back at the reference speed in `GAIT`, which must match `dogGaitRate` in `dog-motion.ts`.

The build prints the worst distance a leg could not reach. A large value means a pose asks for too long a leg.

## Clips

| Clip | Seconds | Notes |
| --- | ---: | --- |
| idle | 8 | breathing, weight shift, looking around |
| walk, carry | 1 | four-beat walk |
| run, carry_run | 0.5 | gallop with a flexing back |
| sit, sit_idle | 1, 4 | hindquarters and all paws on the ground |
| stand_up | 0.6 | sit → stand |
| lie_down, get_up | 1, 0.8 | stand → lie, lie → stand |
| sleep, sad | 6, 4 | chin on the forepaws; lying with a low head |
| sniff, eat | 3, 2 | nose at the grass; mouth over the bowl |
| happy, bark, pet, shake, roll_over | 1.5, 0.75, 2, 1.5, 3.5 | play bow and hop; two barks; leaning in; shake from nose to tail; belly up |

`mouth_closed`, `mouth_open` and `pant` drive only the jaw.

## At runtime

- `Dog` never blends two postures directly: `dogPassage` picks the clip between standing, sitting and lying, and the dog does not travel until it is up. Reduced motion skips these passages.
- Turning eases in and out. On the spot, the walk plays at the speed of the circle the paws describe; while moving, chest and neck bend into the turn.
- `dog-eyes.ts` adds eyelids for blinking and sleeping, because the eyes are painted on the mesh.

Preview every clip with `npm run dev:garden` at `/dog-animations.html`. `dog-animation.test.ts` covers names, seams, grounding, paw speed, passages, feeding and fetch.
