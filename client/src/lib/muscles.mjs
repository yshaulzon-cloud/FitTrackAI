// Muscle groups are stored in Hebrew (plans, logs, the exercise library). Hebrew shows them as they are;
// every other language reads the name from the catalogs. An unknown group stays as it was written.

const MUSCLE_KEYS = {
  'חזה': 'muscle.chest',
  'גב': 'muscle.back',
  'כתפיים': 'muscle.shoulders',
  'זרועות': 'muscle.arms',
  'רגליים': 'muscle.legs',
  'תאומים': 'muscle.calves',
  'ליבה': 'muscle.core',
  'אירובי': 'muscle.cardio',
  'כללי': 'muscle.general',
};

export function muscleName(group, isHe, tr) {
  return isHe || !MUSCLE_KEYS[group] ? group : tr(MUSCLE_KEYS[group]);
}
