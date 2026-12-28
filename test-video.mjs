import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import {
  newClip,
  newProject,
  end,
  lengthOf,
  snap,
  sourceTime,
  valueAt,
  setValue,
  compound,
  slice,
  trim,
  split,
  range,
  setSpeed,
  outputSize,
  parseSrt,
  toSrt,
  switchSequence,
} from './webapp/video/timeline.js';
import { bandAt, curveValue, identity } from './webapp/video/grade.js';

const near = (a, b) => assert(Math.abs(a - b) < 1e-7, a + ' != ' + b);
const media = newClip('video', 1, 6, 1, { offset: 3, speed: 1.5 });
setValue(media, 'x', 0, 10, true);
setValue(media, 'x', 3, 70);
setValue(media, 'x', 6, 90);
near(valueAt(media, 'x', 1.5), 40);
for (const reverse of [false, true]) {
  const c = { ...media, reverse };
  const [left, right] = split(c, 3);
  assert.notEqual(left.id, right.id);
  assert.equal(end(left), right.start);
  assert.equal(end(right), end(c));
  for (const part of [left, right, trim(c, 'left', 2.5, 15), trim(c, 'right', 5.25, 15), slice(c, 0.75, 4.25)]) {
    for (let t = 0; t <= part.duration; t += 0.25) {
      near(sourceTime(c, t + part.start - c.start), sourceTime(part, t));
      near(valueAt(c, 'x', t + part.start - c.start), valueAt(part, 'x', t));
    }
  }
  const extended = trim(c, 'right', 40, 15);
  near(sourceTime(extended, extended.duration), reverse ? 0 : 15);
  assert.equal(split(c, 1).length, 1);
  setSpeed(right, 3);
  assert.equal(right.duration, 2);
  near(valueAt(right, 'x', 0.5), 70);
}
const title = newClip('text', 3, 2, 3, { text: 'Giới trẻ\nThượng Thụy' });
assert.equal(trim(title, 'left', 0).duration, 5);
const group = compound([title, media]);
assert.equal(group.start, 1);
assert.equal(group.duration, 6);
assert.equal(group.children[0].start, 2);
const [, groupCopy] = split(group, 4);
assert.notEqual(groupCopy.children[0].id, group.children[0].id);
assert.equal(groupCopy.offset, 3);
assert.equal(lengthOf([title, media]), 7);
assert.equal(snap(0.95, [0, 1, 2], 0.1), 1);
assert.equal(snap(0.8, [], 1), 0.8);
assert.equal(snap(0.8, [2, 4], 0.1), 0.8);
const p = newProject();
p.clips = [title, media];
p.marks = [1.5, 20];
assert.deepEqual(range(p), [1.5, 7]);
switchSequence(p, 2);
assert.deepEqual(range(p), [0, 0]);
p.clips = [group];
p.ratio = '9:16';
switchSequence(p, 1);
assert.deepEqual(range(p), [1.5, 7]);
assert.equal(p.ratio, '16:9');
switchSequence(p, 2);
assert.equal(p.clips[0].id, group.id);
assert.equal(p.ratio, '9:16');
assert.deepEqual(outputSize('9:16', 1920), [1080, 1920]);
assert.deepEqual(outputSize('1:1', 720), [720, 720]);
assert.deepEqual(outputSize('16:9', 854), [854, 480]);
assert.deepEqual(parseSrt(toSrt([media, title])), [{ start: 3, duration: 2, text: title.text }]);
assert.deepEqual(parseSrt('1\r\n00:00:02,125 --> 00:00:03,625\r\n<i>Chào</i>\r\n'), [
  { start: 2.125, duration: 1.5, text: 'Chào' },
]);
assert.equal(bandAt([255, 0, 0]), 0);
assert.equal(bandAt([0, 0, 255]), 5);
for (let i = 0; i <= 100; i++) near(curveValue(identity, i / 100), i / 100);
near(
  curveValue(
    [
      [0, 0],
      [0.5, 0.8],
      [1, 1],
    ],
    0.5,
  ),
  0.8,
);
const assets = vm.runInNewContext(readFileSync('webapp/sw.js', 'utf8') + '\nCORE_ASSETS', {
  self: { addEventListener() {} },
});
for (const asset of assets) assert(existsSync('webapp/' + asset), asset);
for (const file of assets.filter((x) => x.startsWith('./video/') && x.endsWith('.js'))) {
  const source = readFileSync('webapp/' + file, 'utf8');
  for (const [, src] of source.matchAll(/from '([^']+)'/g)) {
    const url = new URL(src, 'https://example.invalid/' + file);
    assert(assets.includes('.' + url.pathname), file + ' missing dependency ' + src);
  }
}
console.log('Video timeline, keyframes, color, subtitles and PWA assets passed.');
