import assert from 'node:assert/strict';
import { FramePacer } from '../src/pacing';

// issue #39: an idle 60 Hz screen draws every other frame (~33–40 ms apart). That must never
// trip the slow-device switch, or the camera jumps and the post-processing (warm grade, AO) disappears.
{
  const p = new FramePacer();
  let drawn = 0, switched = false;
  for (let i = 0; i < 2000; i++) {
    if (p.shouldSkip(true)) continue;
    drawn++;
    if (p.sample(0.038, true)) switched = true;
  }
  assert.ok(drawn > 900 && drawn < 1100, 'idle draws about every other frame');
  assert.equal(switched, false, 'idle half-rate frames never count as slow');
}

// active play: never skips frames
{
  const p = new FramePacer();
  for (let i = 0; i < 10; i++) assert.equal(p.shouldSkip(false), false);
}

// a genuinely slow device while someone is playing still gets switched to low quality
{
  const p = new FramePacer();
  let switched = false;
  for (let i = 0; i < 240; i++) if (p.sample(0.05, false)) switched = true;
  assert.equal(switched, true);
}

// a smooth device stays in high quality; a long pause (tab hidden, >1 s) is ignored
{
  const p = new FramePacer();
  let switched = false;
  for (let i = 0; i < 1000; i++) if (p.sample(i % 100 === 0 ? 3 : 0.017, false)) switched = true;
  assert.equal(switched, false);
}

console.log('pacing ok');
