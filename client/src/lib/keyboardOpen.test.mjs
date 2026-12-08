import test from 'node:test';
import assert from 'node:assert/strict';
import { isTextEntry, nextKeyboardState } from './keyboardOpen.mjs';

const input = (type, extra = {}) => ({ tagName: 'INPUT', type, ...extra });

// Runs a series of measurements and returns whether the keyboard counts as open after each one.
function openAfter(steps) {
  let state = null;
  return steps.map(([height, textFocused, width = 360]) => {
    state = nextKeyboardState(state, { width, height, textFocused });
    return state.open;
  });
}

test('typing fields open a keyboard', () => {
  for (const type of ['text', 'number', 'email', 'password', 'search', 'tel', 'url', undefined]) {
    assert.equal(isTextEntry(input(type)), true, String(type));
  }
  assert.equal(isTextEntry({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTextEntry({ tagName: 'DIV', isContentEditable: true }), true);
});

test('pickers, switches, buttons and locked fields do not', () => {
  for (const type of ['checkbox', 'radio', 'range', 'date', 'time', 'submit', 'button', 'file', 'color']) {
    assert.equal(isTextEntry(input(type)), false, type);
  }
  assert.equal(isTextEntry(input('text', { disabled: true })), false);
  assert.equal(isTextEntry(input('text', { readOnly: true })), false);
  assert.equal(isTextEntry({ tagName: 'SELECT' }), false);
  assert.equal(isTextEntry({ tagName: 'BODY' }), false);
  assert.equal(isTextEntry(null), false);
});

test('open while a field is focused and the window shrank, closed again when it grows back', () => {
  // tap the field, keyboard slides up, keyboard closed by Back (the field keeps the focus)
  assert.deepEqual(openAfter([[740, false], [740, true], [420, true], [740, true]]), [false, false, true, false]);
});

test('a smaller window with nothing to type into is not a keyboard', () => {
  assert.deepEqual(openAfter([[740, false], [420, false]]), [false, false]);
});

test('a browser address bar is too small to count', () => {
  assert.deepEqual(openAfter([[740, true], [684, true]]), [false, false]);
});

test('a new width starts the measuring again', () => {
  assert.deepEqual(openAfter([[740, true, 360], [360, true, 740]]), [false, false]);
});
