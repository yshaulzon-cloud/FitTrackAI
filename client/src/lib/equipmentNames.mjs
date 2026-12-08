// Short equipment names and difficulty levels as shown next to an exercise. Hebrew comes from the exercise
// library itself; every other language from the catalogs.
import { EQUIPMENT_LABELS, DIFFICULTY_LABELS } from './exerciseLibrary.mjs';

const EQUIPMENT_KEYS = {
  dumbbells: 'equipmentChip.dumbbells',
  barbell: 'equipment.barbell',
  machines: 'equipment.machine',
  bands: 'equipment.bands',
  pullup_bar: 'equipmentChip.pullupBar',
  dip_bars: 'equipmentChip.dipBars',
  kettlebell: 'equipmentChip.kettlebell',
  none: 'equipmentChip.none',
};
const DIFFICULTY_KEYS = { 1: 'difficulty.easy', 2: 'difficulty.medium', 3: 'difficulty.hard' };

export function equipmentName(id, isHe, tr) {
  if (isHe) return EQUIPMENT_LABELS[id]?.he || id;
  return EQUIPMENT_KEYS[id] ? tr(EQUIPMENT_KEYS[id]) : (EQUIPMENT_LABELS[id]?.en || id); // "TRX" is TRX everywhere
}

export function difficultyName(level, isHe, tr) {
  if (isHe) return DIFFICULTY_LABELS[level]?.he || '';
  return DIFFICULTY_KEYS[level] ? tr(DIFFICULTY_KEYS[level]) : '';
}
