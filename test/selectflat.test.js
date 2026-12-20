import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import selectFlat, { selectFlat as named, selectflat } from '../selectflat.js';
let dom;
beforeEach(() => {
  dom = new JSDOM('<!doctype html><body></body>');
  for (const key of ['document', 'Element', 'Event']) globalThis[key] = dom.window[key];
});
afterEach(() => { dom.window.close(); for (const key of ['document', 'Element', 'Event']) delete globalThis[key]; });
const buttons = f => [...f.querySelectorAll('.selectflat__option')];
function fire(node, type, props = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, props); node.dispatchEvent(event); return event;
}
function events(f) { const log = []; for (const type of ['input', 'change']) f.addEventListener(type, () => log.push(type)); return log; }
test('exports and empty controls', () => {
  assert.equal(named, selectFlat); assert.equal(selectflat, selectFlat);
  assert.equal(selectFlat().value, undefined);
  assert.deepEqual(selectFlat({ multiple: true }).value, []);
});
test('array shorthand, unique ids and initial radio state', () => {
  const f = selectFlat(['A', 'B']);
  assert.equal(f.value, 'A'); assert.notEqual(f.id, selectFlat().id);
  assert.equal(buttons(f)[0].getAttribute('aria-checked'), 'true');
  assert.equal(buttons(f)[1].getAttribute('role'), 'radio');
});
test('hover previews without committing and leave restores selection', () => {
  const f = selectFlat(['A', 'B']); const log = events(f);
  fire(buttons(f)[1], 'pointerover'); assert.equal(f.value, 'B');
  assert.equal(buttons(f)[0].dataset.selected, 'true');
  fire(f.querySelector('.selectflat__options'), 'pointerleave');
  assert.equal(f.value, 'A'); assert.deepEqual(log, ['input', 'input']);
});
test('focus previews and click commits with ordered events', () => {
  const f = selectFlat(['A', 'B']); const log = events(f);
  fire(buttons(f)[1], 'focusin'); assert.equal(f.value, 'B');
  fire(buttons(f)[1], 'click'); fire(buttons(f)[1], 'focusout');
  assert.equal(f.value, 'B'); assert.deepEqual(log, ['input', 'input', 'change']);
});
test('setters, silent updates and reset restore initial value', () => {
  const f = selectFlat({ options: ['A', 'B'], value: 'B', output: true }); const log = events(f);
  assert.equal(f.setValue('A', { dispatch: false }), f);
  assert.equal(f.output.value, 'A'); assert.deepEqual(log, []);
  f.value = 'B'; assert.deepEqual(log, ['input', 'change']);
  f.setValue('A'); assert.equal(f.resetValue({ dispatch: false }), f); assert.equal(f.value, 'B');
});
test('native reset and submit behavior', async () => {
  const f = selectFlat(['A', 'B']); f.setValue('B'); const log = events(f);
  fire(f, 'reset'); await Promise.resolve(); assert.equal(f.value, 'A');
  assert.equal(fire(f, 'submit').defaultPrevented, true);
  assert.deepEqual(log, ['input', 'change', 'input', 'change']);
});
test('disabled cells cannot be previewed or clicked', () => {
  const f = selectFlat({ options: ['A', { value: 'B', disabled: true }] });
  fire(buttons(f)[1], 'pointerover'); fire(buttons(f)[1], 'click'); assert.equal(f.value, 'A');
  assert.equal(buttons(f)[1].tabIndex, -1);
});
test('multiple values are ordered, deduplicated and forced values persist', () => {
  const f = selectFlat({ multiple: true, options: [{ value: 'A', forced: true }, 'B', 'C'], value: ['C', 'C'] });
  assert.deepEqual(f.value, ['A', 'C']); fire(buttons(f)[0], 'click');
  fire(buttons(f)[1], 'click'); assert.deepEqual(f.value, ['A', 'B', 'C']);
  fire(buttons(f)[2], 'click'); assert.deepEqual(f.value, ['A', 'B']);
  f.setValue([]); assert.deepEqual(f.value, ['A']);
  f.initialValue.push('B'); f.value.push('B'); assert.deepEqual(f.initialValue, ['A', 'C']); assert.deepEqual(f.value, ['A']);
});
test('object identity, NaN and missing values', () => {
  const obj = {}; const f = selectFlat({ options: [obj, NaN, 0] });
  f.setValue(NaN); assert.ok(Number.isNaN(f.value)); f.setValue(obj); assert.equal(f.value, obj);
  f.setValue('unknown'); assert.equal(f.value, obj);
});
test('layout normalization and text labels', () => {
  const f = selectFlat({ options: ['<b>safe</b>'], layout: { size: 24, gap: 3, direction: 'bad', wrap: false }, text: { visibility: 'ALWAYS', width: 'auto' } });
  assert.deepEqual(f.layout, { size: '24px', gap: '3px', direction: 'row', wrap: 'nowrap' });
  assert.equal(buttons(f)[0].dataset.textWidth, 'content'); assert.equal(buttons(f)[0].dataset.textVisibility, 'always');
  assert.equal(f.querySelector('b'), null);
});
test('image elements are cloned and fit aliases normalized', () => {
  const img = document.createElement('img'); img.id = 'original';
  const f = selectFlat({ options: [{ value: 'flag', image: img, fit: 'crop' }], output: true });
  assert.equal(f.options[0].image.fit, 'cover'); assert.equal(img.id, 'original');
  assert.equal(f.querySelectorAll('img').length, 2);
  for (const clone of f.querySelectorAll('img')) { assert.notEqual(clone, img); assert.equal(clone.id, ''); }
});
test('touch tap previews, second tap commits and synthetic click is suppressed', () => {
  const f = selectFlat(['A', 'B']); const b = buttons(f)[1]; const log = events(f);
  const props = { pointerType: 'touch', pointerId: 1, clientX: 0, clientY: 0 };
  fire(b, 'pointerdown', props); fire(b, 'pointerup', props);
  assert.equal(f.value, 'B'); assert.equal(buttons(f)[0].dataset.selected, 'true');
  fire(b, 'pointerdown', props); fire(b, 'pointerup', props);
  assert.equal(b.dataset.selected, 'true'); const count = log.length;
  fire(b, 'click'); assert.equal(log.length, count);
});
test('touch cancellation restores committed value', () => {
  const f = selectFlat(['A', 'B']); const props = { pointerType: 'touch', pointerId: 2 };
  fire(buttons(f)[1], 'pointerdown', props); fire(buttons(f)[1], 'pointercancel', props);
  assert.equal(f.value, 'A');
});
for (const theme of ['dark', 'ocean', 'forest']) test(`${theme} stylesheet loads and applies only to matching forms`, () => {
  const style = document.createElement('style'); style.textContent = readFileSync(new URL(`../themes/${theme}.css`, import.meta.url), 'utf8');
  document.head.append(style);
  const f = selectFlat(['A']); f.dataset.theme = theme; document.body.append(f);
  const plain = selectFlat(['A']); document.body.append(plain);
  assert.equal(style.sheet.cssRules.length, 1);
  assert.ok(f.matches(style.sheet.cssRules[0].selectorText)); assert.ok(!plain.matches(style.sheet.cssRules[0].selectorText));
  const rules = style.sheet.cssRules[0].style;
  assert.notEqual(rules.getPropertyValue('--selectflat-selected'), rules.getPropertyValue('--selectflat-selected-text'));
  assert.ok(f.querySelector('style').textContent.includes(':where(#'));
});
