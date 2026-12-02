// Run with:  node --test src/lib/homeExercises.test.mjs   (from client/)
// Task 7: home mode must keep the program-week fields of the gym exercise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toHomeExercises } from './homeExercises.mjs';

test('toHomeExercises keeps sets, baseSets and programNote (deload / extra set)', () => {
  const gym = [
    { name: 'לחיצת חזה שטוח (Bench Press)', sets: 2, baseSets: 4, programNote: 'deload', reps: '6-8', muscleGroup: 'חזה' },
    { name: 'סקוואט (Squat)', sets: 5, baseSets: 4, programNote: 'extraSet', reps: '6-10', muscleGroup: 'רגליים' },
    { name: 'הרמה צדדית (Lateral Raise)', sets: 3, reps: '12-15', muscleGroup: 'כתפיים' },
  ];
  const home = toHomeExercises(gym);
  assert.equal(home[0].name, 'שכיבות סמיכה (Push Ups)');
  assert.deepEqual([home[0].sets, home[0].baseSets, home[0].programNote], [2, 4, 'deload']);
  assert.equal(home[1].name, "לאנג'ים (Lunges)");
  assert.deepEqual([home[1].sets, home[1].baseSets, home[1].programNote], [5, 4, 'extraSet']);
  assert.equal(home[1].altName, 'סקוואט בולגרי (Bulgarian Split Squat)');
  assert.equal(home[2].sets, 3);
  assert.equal('programNote' in home[2], false); // nothing invented
  assert.equal(home[0].muscleGroup, 'חזה');
  assert.equal(gym[0].name, 'לחיצת חזה שטוח (Bench Press)'); // input not mutated
});

test('toHomeExercises: unmapped exercises pass through unchanged, empty input is safe', () => {
  const ex = { name: 'Unknown', sets: 3, baseSets: 3, programNote: 'return', reps: '10' };
  assert.equal(toHomeExercises([ex])[0], ex);
  assert.deepEqual(toHomeExercises(undefined), []);
});
