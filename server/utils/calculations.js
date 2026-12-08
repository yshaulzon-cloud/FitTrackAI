/**
 * Mifflin-St Jeor formula for REE (Resting Energy Expenditure)
 * Most accurate for general population and overweight individuals (ISSN 2024)
 */
function calculateREE(weight, height, age, gender) {
  if (gender === 'male') {
    return 10 * weight + 6.25 * height - 5 * age + 5;
  }
  return 10 * weight + 6.25 * height - 5 * age - 161;
}

/**
 * Katch-McArdle formula (when body fat % is known)
 * Preferred for athletes and people with high muscle mass (±5% deviation)
 * Essential for strength athletes and bodybuilders
 */
function calculateREE_KatchMcArdle(weight, bodyFatPercentage) {
  const ffm = weight * (1 - bodyFatPercentage / 100);
  return 370 + 21.6 * ffm;
}

/**
 * Calculate Fat-Free Mass (LBM/FFM) from weight and body fat %
 */
function calculateFFM(weight, bodyFatPercentage) {
  if (!bodyFatPercentage) return null;
  return weight * (1 - bodyFatPercentage / 100);
}

/**
 * Activity multiplier based on workouts per week
 */
function getActivityMultiplier(workoutsPerWeek) {
  if (workoutsPerWeek <= 1) return 1.2;
  if (workoutsPerWeek <= 2) return 1.375;
  if (workoutsPerWeek <= 4) return 1.55;
  if (workoutsPerWeek <= 5) return 1.725;
  return 1.9;
}

/**
 * Calculate TDEE (Total Daily Energy Expenditure)
 */
function calculateTDEE(profile) {
  const { weight, height, age, gender, workoutsPerWeek, bodyFatPercentage } = profile;

  let ree;
  let formulaUsed;
  if (bodyFatPercentage) {
    ree = calculateREE_KatchMcArdle(weight, bodyFatPercentage);
    formulaUsed = 'Katch-McArdle';
  } else {
    ree = calculateREE(weight, height, age, gender);
    formulaUsed = 'Mifflin-St Jeor';
  }

  const activityMultiplier = getActivityMultiplier(workoutsPerWeek);
  return { tdee: Math.round(ree * activityMultiplier), ree: Math.round(ree), formulaUsed };
}

/**
 * Calculate daily calorie target based on goal
 * Based on ISSN 2024-2026 recommendations:
 * - Cut: 20% deficit (0.5-1% body weight loss per week)
 * - Recomp: small deficit of 200-300 kcal (enables MPS while using fat stores)
 * - Bulk: 10% surplus (5-20% range, 10% ideal for lean gains)
 * - Maintain: TDEE (±100-200 buffer considered maintenance)
 */
function calculateCalorieTarget(tdee, goal, weight, bodyFatPercentage) {
  switch (goal) {
    case 'bulk':
      // 10% surplus - optimal for lean bulk (ISSN)
      return Math.round(tdee * 1.10);
    case 'cut': {
      // 20% deficit as per the document example
      const deficit = Math.round(tdee * 0.20);
      const target = tdee - deficit;
      // Safety: don't go below 30 kcal/kg FFM if body fat is known
      if (bodyFatPercentage) {
        const ffm = weight * (1 - bodyFatPercentage / 100);
        const minimumCal = Math.round(ffm * 30);
        return Math.max(target, minimumCal);
      }
      return target;
    }
    case 'recomp':
      // Small deficit of 200-300 kcal for body recomposition
      return Math.round(tdee - 250);
    case 'maintain':
    default:
      return tdee;
  }
}

/**
 * Calculate macronutrient targets
 * Based on ISSN 2024-2026 and DGA 2025-2030 recommendations:
 *
 * Protein (per kg body weight):
 * - General population: 1.2-1.6 g/kg (DGA 2025)
 * - Resistance training + cut: 1.6-2.4 g/kg (ISSN)
 * - Lean athletes in aggressive deficit: 2.3-3.1 g/kg FFM
 * - Recomp: minimum 2.0 g/kg
 *
 * Fat: 20-30% of calories (minimum 20% to maintain testosterone)
 * Carbs: 2-5 g/kg for strength athletes, remainder of calories
 * Fiber: 25-35 g/day target
 */
function calculateMacros(weight, calorieTarget, goal, experience, bodyFatPercentage) {
  // Protein calculation based on goal and experience
  let proteinPerKg;
  switch (goal) {
    case 'bulk':
      // 1.6-2.2 g/kg for lean bulk (ISSN)
      proteinPerKg = experience === 'advanced' ? 2.2 : experience === 'intermediate' ? 2.0 : 1.8;
      break;
    case 'cut':
      // 1.8-2.4 g/kg in deficit to preserve muscle
      if (experience === 'advanced') {
        proteinPerKg = 2.4;
      } else if (experience === 'intermediate') {
        proteinPerKg = 2.2;
      } else {
        proteinPerKg = 1.8;
      }
      break;
    case 'recomp':
      // Minimum 2.0 g/kg for recomposition success
      proteinPerKg = experience === 'advanced' ? 2.4 : 2.0;
      break;
    case 'maintain':
    default:
      // 1.6-2.2 g/kg for maintenance (ISSN)
      proteinPerKg = experience === 'advanced' ? 2.2 : experience === 'intermediate' ? 1.8 : 1.6;
  }

  const protein = Math.round(weight * proteinPerKg);
  const proteinCalories = protein * 4;

  // Fat: 20-35% of calories depending on goal
  // Minimum 20% to protect hormonal function (testosterone)
  // Maintain: 20-35% (0.5-1.5 g/kg), Bulk: ~25-30%, Cut/Recomp: ~25%
  let fatPercent;
  if (goal === 'maintain') {
    fatPercent = 0.28; // Middle of 20-35% range
  } else if (goal === 'bulk') {
    fatPercent = 0.25; // Lower fat to leave room for carbs for training fuel
  } else {
    fatPercent = 0.25;
  }
  const fatCalories = Math.round(calorieTarget * fatPercent);
  const fat = Math.round(fatCalories / 9);

  // Ensure minimum 20% fat threshold
  const minFatCalories = Math.round(calorieTarget * 0.20);
  const minFat = Math.round(minFatCalories / 9);
  const actualFat = Math.max(fat, minFat);
  const actualFatCalories = actualFat * 9;

  // Carbs: remaining calories
  // Maintain: 3-5 g/kg (45-60%), Bulk: 3-5 g/kg, Cut: remainder after protein+fat
  const carbCalories = Math.max(0, calorieTarget - proteinCalories - actualFatCalories);
  const carbs = Math.round(carbCalories / 4);

  // Protein per meal (0.4-0.55 g/kg per meal, 3-6 meals)
  // Bulk/Maintain: 4 meals, Cut/Recomp: 5 meals for better satiety
  const mealsPerDay = goal === 'cut' || goal === 'recomp' ? 5 : 4;
  const proteinPerMeal = Math.round(protein / mealsPerDay);

  // Fiber target: 25-35 g/day
  const fiberTarget = weight > 80 ? 35 : 25;

  return {
    protein,
    carbs,
    fat: actualFat,
    proteinPerKg,
    proteinPerMeal,
    mealsPerDay,
    fiberTarget,
    macroPercent: {
      protein: Math.round((proteinCalories / calorieTarget) * 100),
      carbs: Math.round((carbCalories / calorieTarget) * 100),
      fat: Math.round((actualFatCalories / calorieTarget) * 100),
    },
  };
}

/**
 * Calculate weekly weight change target
 * Cut: ISSN recommends 0.5-1.0% loss per week for muscle preservation
 * Bulk: Weight gain rate by experience level (per month):
 *   - Beginner: 1-1.5% body weight/month
 *   - Intermediate: 0.5-1% body weight/month
 *   - Advanced: <0.5% body weight/month
 * Maintain: weight should stay stable (±0.5 kg/week fluctuation is normal)
 */
function calculateWeeklyWeightTarget(weight, goal, experience) {
  if (goal === 'cut') {
    return {
      direction: 'loss',
      min: Math.round(weight * 0.005 * 100) / 100, // 0.5%/week
      max: Math.round(weight * 0.010 * 100) / 100, // 1.0%/week
    };
  }
  if (goal === 'recomp') {
    return {
      direction: 'loss',
      min: 0,
      max: Math.round(weight * 0.003 * 100) / 100,
    };
  }
  if (goal === 'bulk') {
    // Monthly rates converted to weekly (÷ 4.33)
    let minMonthly, maxMonthly;
    if (experience === 'advanced') {
      minMonthly = 0.002; // ~0.2%
      maxMonthly = 0.005; // 0.5%
    } else if (experience === 'intermediate') {
      minMonthly = 0.005; // 0.5%
      maxMonthly = 0.010; // 1.0%
    } else {
      minMonthly = 0.010; // 1.0%
      maxMonthly = 0.015; // 1.5%
    }
    return {
      direction: 'gain',
      min: Math.round((weight * minMonthly / 4.33) * 100) / 100,
      max: Math.round((weight * maxMonthly / 4.33) * 100) / 100,
      monthlyMin: Math.round(weight * minMonthly * 100) / 100,
      monthlyMax: Math.round(weight * maxMonthly * 100) / 100,
    };
  }
  if (goal === 'maintain') {
    return {
      direction: 'stable',
      min: 0,
      max: 0.5, // Normal daily fluctuation
    };
  }
  return null;
}

/**
 * BMI Calculation: weight(kg) / height(m)²
 * WHO Classification:
 *   < 18.5       Underweight
 *   18.5 - 24.9  Normal
 *   25.0 - 29.9  Overweight
 *   30.0 - 34.9  Obese I
 *   35.0 - 39.9  Obese II
 *   >= 40        Obese III
 */
function calculateBMI(weight, heightCm) {
  const heightM = heightCm / 100;
  const bmi = weight / (heightM * heightM);
  return Math.round(bmi * 10) / 10;
}

function classifyBMI(bmi) {
  if (bmi < 18.5) return 'underweight';
  if (bmi < 25) return 'normal';
  if (bmi < 30) return 'overweight';
  if (bmi < 35) return 'obese1';
  if (bmi < 40) return 'obese2';
  return 'obese3';
}

/**
 * Target weight range based on BMI 18.5-24.9
 * Returns min/max healthy weight for the given height
 */
function getHealthyWeightRange(heightCm) {
  const heightM = heightCm / 100;
  return {
    min: Math.round(18.5 * heightM * heightM * 10) / 10,
    max: Math.round(24.9 * heightM * heightM * 10) / 10,
  };
}

/**
 * Full BMI analysis with recommendations
 * Returns BMI value, classification, healthy range, target weight,
 * weight delta, recommended weekly rate, and daily calorie adjustment
 */
function generateBMIAnalysis(profile) {
  const { weight, height, age, gender, experience, goal } = profile;
  const bmi = calculateBMI(weight, height);
  const classification = classifyBMI(bmi);
  const healthyRange = getHealthyWeightRange(height);

  // BMI-based health recommendation (what the body "needs")
  let recommendedGoal;
  let healthBasedRate;
  if (classification === 'underweight') {
    recommendedGoal = 'bulk';
    healthBasedRate = 0.3;
  } else if (classification === 'normal') {
    recommendedGoal = 'maintain';
    healthBasedRate = 0;
  } else if (classification === 'overweight') {
    recommendedGoal = 'cut';
    healthBasedRate = 0.5;
  } else if (classification === 'obese1') {
    recommendedGoal = 'cut';
    healthBasedRate = 0.7;
  } else {
    recommendedGoal = 'cut';
    healthBasedRate = 1.0;
  }

  // Target weight follows the USER'S chosen goal (with health-based fallbacks
  // when the goal is unset or contradicts the BMI direction). This is what
  // lets a user at a normal BMI explicitly pick "bulk" and have the app
  // generate a higher target — instead of saying "you're already at your goal".
  const userGoal = goal || recommendedGoal;
  let targetWeight;
  let weeklyRate;

  if (userGoal === 'maintain' || userGoal === 'recomp') {
    targetWeight = weight;
    weeklyRate = 0;
  } else if (userGoal === 'bulk') {
    // Underweight: get into the healthy range. Otherwise: +5kg muscle bulk.
    targetWeight = classification === 'underweight'
      ? healthyRange.min
      : weight + 5;
    weeklyRate = healthBasedRate > 0 && recommendedGoal === 'bulk'
      ? healthBasedRate
      : 0.3;
  } else if (userGoal === 'cut') {
    // Overweight/obese: drop into the healthy range. Otherwise: -5kg, but
    // never below the bottom of the healthy band.
    targetWeight = (classification === 'overweight' || classification === 'obese1'
      || classification === 'obese2' || classification === 'obese3')
      ? healthyRange.max
      : Math.max(healthyRange.min, weight - 5);
    weeklyRate = healthBasedRate > 0 && recommendedGoal === 'cut'
      ? healthBasedRate
      : 0.5;
  } else {
    targetWeight = weight;
    weeklyRate = 0;
  }
  targetWeight = Math.round(targetWeight * 10) / 10;

  // Weight delta (positive = need to lose, negative = need to gain)
  const weightDelta = Math.round((weight - targetWeight) * 10) / 10;

  // Estimated weeks to target
  const weeksToTarget = weightDelta !== 0 && weeklyRate > 0
    ? Math.round(Math.abs(weightDelta) / weeklyRate)
    : 0;

  // Daily calorie adjustment: 1 kg fat ≈ 7700 kcal
  // weeklyRate kg/week => weeklyRate * 7700 / 7 = daily surplus/deficit
  const dailyCalorieAdjustment = weeklyRate > 0
    ? Math.round((weeklyRate * 7700) / 7)
    : 0;

  return {
    bmi,
    classification,
    healthyRange,
    targetWeight,
    weightDelta,
    weeklyRate,
    weeksToTarget,
    dailyCalorieAdjustment,
    recommendedGoal,
  };
}

/**
 * MET-based calorie burn calculation (2024 Compendium)
 * Energy Expenditure (kcal) = MET * 3.5 * weight(kg) / 200 * duration(min)
 */
function calculateExerciseCalories(met, weightKg, durationMinutes) {
  return Math.round((met * 3.5 * weightKg) / 200 * durationMinutes);
}

/**
 * Food database, per 100 g. Since 30.11.2026 it lives in server/data/foods/foods.json, generated by
 * scripts/food-import/build.js from data/foods/curated.json and the official source files
 * (docs/food-sources.md). Each food there carries its source record, its cross-checks and a
 * confidence level; docs/food-db-report.md lists them. Rule: no value without a source; a value
 * that has none is marked unverified, with its reason (Dec 2026: 713 foods, 511 copied from an official
 * record, 202 unverified). The rest of every approved source is the catalog (data/foods/catalog.json.gz),
 * read by the search, not by this engine.
 * FOOD_DB keeps the engine's shape { id, keys, cal, p (protein), c (carbs incl. fibre), f (fat), fb (fibre) },
 * in file order: longer/more specific names first, generic catch-alls last.
 */
const { FOOD_DB } = require('../data/foods');

/**
 * Estimate nutrition from a free-text meal ("200 גרם חזה עוף + 2 פרוסות לחם").
 * Which foods it names and how much of each — whole words only, quantities and
 * household measures taken into account, nothing guessed from a food's spelling.
 * The reading itself lives in utils/foodText.js (shared with the suggested menus);
 * the measures in data/portions.js first, then the ones each food's source publishes (foods.json).
 * Returns null when no food is recognised.
 */
const { createEstimator } = require('./foodText');
const estimator = createEstimator(FOOD_DB, require('../data/portions'), { foods: require('../data/foods').FOODS, aliases: require('../data/menuWords').aliases });

function estimateNutrition(description) {
  return estimator.estimate(description);
}

/**
 * Generate a weekly workout plan based on user profile
 * Based on ACSM 2026 guidelines:
 * - Consistency over complexity
 * - Each muscle group at least 2x/week
 * - Minimum 10 weekly sets per muscle group for hypertrophy
 * - For strength: 80%+ 1RM; for hypertrophy: 30-80% 1RM to near failure
 *
 * Uses Upper/Lower split model as recommended in the body recomp document
 */
function generateWorkoutPlan(profile) {
  const { goal, workoutsPerWeek, experience } = profile;

  // Rep ranges based on goal
  const strengthReps = '5-8';
  const hypertrophyReps = '10-15';
  const enduranceReps = '12-20';

  // For cut/recomp: prioritize maintaining strength (heavier loads)
  // For bulk: mix strength and hypertrophy
  const isDeficit = goal === 'cut' || goal === 'recomp';

  const exercises = {
    // Upper body - strength focus
    upperStrength: [
      { name: 'לחיצת חזה שטוח (Bench Press)', sets: 4, reps: strengthReps, muscleGroup: 'חזה' },
      { name: 'חתירה במוט (Barbell Row)', sets: 4, reps: strengthReps, muscleGroup: 'גב' },
      { name: 'לחיצת כתפיים (Overhead Press)', sets: 3, reps: strengthReps, muscleGroup: 'כתפיים' },
      { name: 'מתח (Pull Ups)', sets: 3, reps: '6-10', muscleGroup: 'גב' },
      { name: 'כפיפת מרפק (Bicep Curl)', sets: 3, reps: '10-12', muscleGroup: 'זרועות' },
      { name: 'פשיטת מרפק בכבל (Tricep Pushdown)', sets: 3, reps: '10-12', muscleGroup: 'זרועות' },
    ],
    // Upper body - hypertrophy focus
    upperHypertrophy: [
      { name: 'מתח (Pull Ups)', sets: 3, reps: hypertrophyReps, muscleGroup: 'גב' },
      { name: 'לחיצת חזה משופע דמבלים (Incline DB Press)', sets: 3, reps: hypertrophyReps, muscleGroup: 'חזה' },
      { name: 'הרמה צדדית (Lateral Raise)', sets: 4, reps: '12-15', muscleGroup: 'כתפיים' },
      { name: 'חתירה בכבל (Cable Row)', sets: 3, reps: hypertrophyReps, muscleGroup: 'גב' },
      { name: 'פרפר מכונה (Pec Fly)', sets: 3, reps: '12-15', muscleGroup: 'חזה' },
      { name: 'הרמה אחורית (Rear Delt Fly)', sets: 3, reps: '15-20', muscleGroup: 'כתפיים' },
      { name: 'כפיפה בפטיש (Hammer Curl)', sets: 3, reps: '10-12', muscleGroup: 'זרועות' },
    ],
    // Lower body - strength focus
    lowerStrength: [
      { name: 'סקוואט (Squat)', sets: 4, reps: '6-10', muscleGroup: 'רגליים' },
      { name: 'דדליפט רומני (Romanian Deadlift)', sets: 4, reps: '6-10', muscleGroup: 'רגליים' },
      { name: 'לחיצת רגליים (Leg Press)', sets: 3, reps: '8-10', muscleGroup: 'רגליים' },
      { name: 'מכפוף רגל (Leg Curl)', sets: 3, reps: '10-12', muscleGroup: 'רגליים' },
      { name: 'הרמות עקב (Calf Raise)', sets: 4, reps: '12-15', muscleGroup: 'תאומים' },
    ],
    // Lower body - hypertrophy focus
    lowerHypertrophy: [
      { name: 'לאנג\'ים (Lunges)', sets: 3, reps: enduranceReps, muscleGroup: 'רגליים' },
      { name: 'יישור רגל (Leg Extension)', sets: 3, reps: enduranceReps, muscleGroup: 'רגליים' },
      { name: 'מכפוף רגל (Leg Curl)', sets: 3, reps: enduranceReps, muscleGroup: 'רגליים' },
      { name: 'לחיצת רגליים (Leg Press)', sets: 3, reps: '12-15', muscleGroup: 'רגליים' },
      { name: 'הרמות עקב (Calf Raise)', sets: 4, reps: '15-20', muscleGroup: 'תאומים' },
      { name: 'פלאנק (Plank)', sets: 3, reps: '45-60 שניות', muscleGroup: 'ליבה' },
    ],
    // Full body
    fullBody: [
      { name: 'סקוואט (Squat)', sets: 3, reps: '8-12', muscleGroup: 'רגליים' },
      { name: 'לחיצת חזה שטוח (Bench Press)', sets: 3, reps: '8-12', muscleGroup: 'חזה' },
      { name: 'חתירה במוט (Barbell Row)', sets: 3, reps: '8-12', muscleGroup: 'גב' },
      { name: 'לחיצת כתפיים (Overhead Press)', sets: 3, reps: '8-12', muscleGroup: 'כתפיים' },
      { name: 'דדליפט רומני (Romanian Deadlift)', sets: 3, reps: '10-12', muscleGroup: 'רגליים' },
      { name: 'כפיפת מרפק (Bicep Curl)', sets: 2, reps: '10-12', muscleGroup: 'זרועות' },
      { name: 'פשיטת מרפק בכבל (Tricep Pushdown)', sets: 2, reps: '10-12', muscleGroup: 'זרועות' },
    ],
    core: [
      { name: 'פלאנק (Plank)', sets: 3, reps: '45-60 שניות', muscleGroup: 'ליבה' },
      { name: 'כפיפות בטן (Crunches)', sets: 3, reps: '15-20', muscleGroup: 'ליבה' },
      { name: 'הרמת רגליים (Leg Raise)', sets: 3, reps: '12-15', muscleGroup: 'ליבה' },
    ],
  };

  // Adjust sets for beginners (fewer) and advanced (more)
  const setModifier = experience === 'beginner' ? -1 : experience === 'advanced' ? 1 : 0;

  function adjustSets(exerciseList) {
    return exerciseList.map((ex) => ({
      ...ex,
      sets: Math.max(2, ex.sets + setModifier),
    }));
  }

  // ===== MAINTENANCE PLAN =====
  // Full Body 3x/week, minimal volume (4-6 sets/muscle/week), high intensity RPE 8-9
  // Based on maintenance guide: reduce volume to MV, maintain intensity
  const maintenanceExercises = {
    fullBodyA: [
      { name: 'סקוואט (Squat)', sets: 3, reps: '6-8', muscleGroup: 'רגליים' },
      { name: 'לחיצת חזה שטוח (Bench Press)', sets: 3, reps: '6-8', muscleGroup: 'חזה' },
      { name: 'חתירה במוט (Barbell Row)', sets: 3, reps: '6-8', muscleGroup: 'גב' },
      { name: 'הרמה צדדית (Lateral Raise)', sets: 2, reps: '12-15', muscleGroup: 'כתפיים' },
      { name: 'כפיפת מרפק (Bicep Curl)', sets: 2, reps: '10-12', muscleGroup: 'זרועות' },
    ],
    fullBodyB: [
      { name: 'דדליפט (Deadlift)', sets: 3, reps: '5-8', muscleGroup: 'רגליים' },
      { name: 'לחיצת כתפיים (Overhead Press)', sets: 3, reps: '6-8', muscleGroup: 'כתפיים' },
      { name: 'מתח (Pull Ups)', sets: 3, reps: '6-10', muscleGroup: 'גב' },
      { name: 'לחיצת חזה משופע דמבלים (Incline DB Press)', sets: 2, reps: '8-10', muscleGroup: 'חזה' },
      { name: 'פשיטת מרפק בכבל (Tricep Pushdown)', sets: 2, reps: '10-12', muscleGroup: 'זרועות' },
    ],
    fullBodyC: [
      { name: 'לחיצת רגליים (Leg Press)', sets: 3, reps: '8-10', muscleGroup: 'רגליים' },
      { name: 'לחיצת חזה שטוח דמבלים (DB Bench Press)', sets: 3, reps: '8-10', muscleGroup: 'חזה' },
      { name: 'חתירה בכבל (Cable Row)', sets: 3, reps: '8-10', muscleGroup: 'גב' },
      { name: 'הרמה צדדית (Lateral Raise)', sets: 2, reps: '12-15', muscleGroup: 'כתפיים' },
      { name: 'הרמות עקב (Calf Raise)', sets: 3, reps: '12-15', muscleGroup: 'תאומים' },
    ],
  };

  // Maintenance plans - Full Body focus, 3x/week regardless of user preference
  // If user selected more days, cap at 3 strength + optional light cardio
  const maintenancePlans = {
    1: [
      { day: 'יום א\' - Full Body', type: 'strength', exercises: maintenanceExercises.fullBodyA },
    ],
    2: [
      { day: 'יום א\' - Full Body A', type: 'strength', exercises: maintenanceExercises.fullBodyA },
      { day: 'יום ב\' - Full Body B', type: 'strength', exercises: maintenanceExercises.fullBodyB },
    ],
    3: [
      { day: 'יום א\' - Full Body A', type: 'strength', exercises: maintenanceExercises.fullBodyA },
      { day: 'יום ב\' - Full Body B', type: 'strength', exercises: maintenanceExercises.fullBodyB },
      { day: 'יום ג\' - Full Body C', type: 'strength', exercises: maintenanceExercises.fullBodyC },
    ],
    4: [
      { day: 'יום א\' - Full Body A', type: 'strength', exercises: maintenanceExercises.fullBodyA },
      { day: 'יום ב\' - Full Body B', type: 'strength', exercises: maintenanceExercises.fullBodyB },
      { day: 'יום ג\' - אירובי קל', type: 'cardio', exercises: [
        { name: 'הליכה מהירה / אופניים', sets: 1, reps: '30-45 דקות', muscleGroup: 'אירובי' },
        ...exercises.core,
      ]},
      { day: 'יום ד\' - Full Body C', type: 'strength', exercises: maintenanceExercises.fullBodyC },
    ],
    5: [
      { day: 'יום א\' - Full Body A', type: 'strength', exercises: maintenanceExercises.fullBodyA },
      { day: 'יום ב\' - אירובי קל', type: 'cardio', exercises: [
        { name: 'הליכה מהירה / אופניים', sets: 1, reps: '30-45 דקות', muscleGroup: 'אירובי' },
      ]},
      { day: 'יום ג\' - Full Body B', type: 'strength', exercises: maintenanceExercises.fullBodyB },
      { day: 'יום ד\' - אירובי קל + ליבה', type: 'cardio', exercises: [
        { name: 'הליכה מהירה / אופניים', sets: 1, reps: '30-45 דקות', muscleGroup: 'אירובי' },
        ...exercises.core,
      ]},
      { day: 'יום ה\' - Full Body C', type: 'strength', exercises: maintenanceExercises.fullBodyC },
    ],
    6: [
      { day: 'יום א\' - Full Body A', type: 'strength', exercises: maintenanceExercises.fullBodyA },
      { day: 'יום ב\' - אירובי קל', type: 'cardio', exercises: [
        { name: 'הליכה מהירה / אופניים', sets: 1, reps: '30-45 דקות', muscleGroup: 'אירובי' },
      ]},
      { day: 'יום ג\' - Full Body B', type: 'strength', exercises: maintenanceExercises.fullBodyB },
      { day: 'יום ד\' - אירובי קל + ליבה', type: 'cardio', exercises: [
        { name: 'הליכה מהירה / אופניים', sets: 1, reps: '30-45 דקות', muscleGroup: 'אירובי' },
        ...exercises.core,
      ]},
      { day: 'יום ה\' - Full Body C', type: 'strength', exercises: maintenanceExercises.fullBodyC },
      { day: 'יום ו\' - אירובי קל', type: 'cardio', exercises: [
        { name: 'הליכה מהירה / אופניים', sets: 1, reps: '30-45 דקות', muscleGroup: 'אירובי' },
      ]},
    ],
  };

  // ===== BULK / CUT / RECOMP PLANS =====
  // Upper/Lower split, 10-20 sets/muscle/week for hypertrophy
  const plans = {
    1: [
      {
        day: 'יום א\' - Full Body (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.fullBody),
      },
    ],
    2: [
      {
        day: 'יום א\' - פלג גוף עליון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.upperStrength),
      },
      {
        day: 'יום ב\' - פלג גוף תחתון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.lowerStrength),
      },
    ],
    3: [
      {
        day: 'יום א\' - פלג גוף עליון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.upperStrength),
      },
      {
        day: 'יום ב\' - פלג גוף תחתון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.lowerStrength),
      },
      {
        day: 'יום ג\' - Full Body + ליבה',
        type: 'hypertrophy',
        exercises: adjustSets(exercises.fullBody),
      },
    ],
    4: [
      {
        day: 'יום א\' - פלג גוף עליון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.upperStrength),
      },
      {
        day: 'יום ב\' - פלג גוף תחתון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.lowerStrength),
      },
      {
        day: 'יום ג\' - פלג גוף עליון (היפרטרופיה)',
        type: 'hypertrophy',
        exercises: adjustSets(exercises.upperHypertrophy),
      },
      {
        day: 'יום ד\' - פלג גוף תחתון (היפרטרופיה)',
        type: 'hypertrophy',
        exercises: adjustSets(exercises.lowerHypertrophy),
      },
    ],
    5: [
      {
        day: 'יום א\' - פלג גוף עליון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.upperStrength),
      },
      {
        day: 'יום ב\' - פלג גוף תחתון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.lowerStrength),
      },
      {
        day: 'יום ג\' - אירובי קל + ליבה',
        type: 'cardio',
        exercises: [
          { name: 'הליכה מהירה / אופניים', sets: 1, reps: '45 דקות', muscleGroup: 'אירובי' },
          ...adjustSets(exercises.core),
        ],
      },
      {
        day: 'יום ד\' - פלג גוף עליון (היפרטרופיה)',
        type: 'hypertrophy',
        exercises: adjustSets(exercises.upperHypertrophy),
      },
      {
        day: 'יום ה\' - פלג גוף תחתון (היפרטרופיה)',
        type: 'hypertrophy',
        exercises: adjustSets(exercises.lowerHypertrophy),
      },
    ],
    6: [
      {
        day: 'יום א\' - פלג גוף עליון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.upperStrength),
      },
      {
        day: 'יום ב\' - פלג גוף תחתון (כוח)',
        type: 'strength',
        exercises: adjustSets(exercises.lowerStrength),
      },
      {
        day: 'יום ג\' - אירובי קל + ליבה',
        type: 'cardio',
        exercises: [
          { name: 'הליכה מהירה / אופניים', sets: 1, reps: '45 דקות', muscleGroup: 'אירובי' },
          ...adjustSets(exercises.core),
        ],
      },
      {
        day: 'יום ד\' - פלג גוף עליון (היפרטרופיה)',
        type: 'hypertrophy',
        exercises: adjustSets(exercises.upperHypertrophy),
      },
      {
        day: 'יום ה\' - פלג גוף תחתון (היפרטרופיה)',
        type: 'hypertrophy',
        exercises: adjustSets(exercises.lowerHypertrophy),
      },
      {
        day: 'יום ו\' - Full Body קל / אירובי',
        type: 'cardio',
        exercises: [
          { name: 'אימון Full Body קל או אירובי בינוני', sets: 1, reps: '40-50 דקות', muscleGroup: 'כללי' },
          { name: '10,000 צעדים', sets: 1, reps: 'לאורך היום', muscleGroup: 'NEAT' },
        ],
      },
    ],
  };

  let plan;

  if (goal === 'maintain') {
    // Maintenance: Full Body, minimal volume, high intensity
    let planKey = Math.max(1, Math.min(6, workoutsPerWeek));
    plan = maintenancePlans[planKey];
  } else {
    // Bulk / Cut / Recomp: Upper/Lower split
    let planKey = Math.max(1, Math.min(6, workoutsPerWeek));
    plan = plans[planKey];
  }

  // Add notes based on goal (using keys for i18n)
  const notes = [];
  if (isDeficit) {
    notes.push('note_keep_weights');
    notes.push('note_strength_before_cardio');
    notes.push('note_prefer_cycling');
  }
  if (goal === 'maintain') {
    notes.push('note_minimum_volume');
    notes.push('note_high_intensity');
    notes.push('note_no_need_increase');
    notes.push('note_zone2_cardio');
  }
  if (goal === 'bulk') {
    notes.push('note_progressive_overload');
    notes.push('note_sets_per_muscle');
    notes.push('note_track_weight_gain');
    notes.push('note_too_fast_gain');
  }

  return { days: plan, notes };
}

// ── Sleep Recommendations ──────────────────────────────────────
// The age ranges are the National Sleep Foundation's (Hirshkowitz et al. 2015,
// Sleep Health 1(1):40-43): teenagers 8-10, adults 7-9, older adults 7-8.
// See docs/sleep-research.md for the sources behind everything sleep-related.
function getSleepRecommendation(age, hadWorkoutToday) {
  // Age-based recommended range (hours) - app minimum age is 13
  let min, max;
  if (age <= 17) { min = 8; max = 10; }
  else if (age <= 25) { min = 7; max = 9; }
  else if (age <= 64) { min = 7; max = 9; }
  else { min = 7; max = 8; }

  // GAMIFICATION ONLY — not a physiological claim. This +1 h only raises the
  // "great sleep" XP tier on a training day (routes/sleep.js → checkSleepGoal);
  // it is NOT shown to the user as a recommended range. An earlier comment said
  // strength training "adds 1-2 hours need"; no source that was actually opened
  // supports that (docs/sleep-research.md, section "calculations.js:1564").
  // Recommendation: remove it. Left as is because XP tiers must not change
  // without a product decision.
  const workoutBonus = hadWorkoutToday ? 1 : 0;

  return {
    min,
    max,
    recommended: max + workoutBonus,
    workoutBonus,
  };
}


// A cycle is the 7 days from the first workout of a series; the next workout
// after those 7 days opens a new one. `workouts` must be the user's WHOLE
// history (any order): where today's cycle starts depends on every earlier one.
// The client mirrors this in client/src/lib/workoutCycle.mjs.
//   cycleCount   workouts in the running cycle (0 once its 7 days are over)
//   limitReached the running cycle already holds maxPerWeek workouts
//   cycleEndsAt  ISO time the full cycle ends; null while limitReached is false
function calculateCycleStatus(workouts, maxPerWeek, now = Date.now()) {
  const none = { limitReached: false, cycleCount: 0, cycleEndsAt: null };
  if (!workouts || workouts.length === 0) return none;
  const sorted = [...workouts].sort((a, b) => new Date(a.date) - new Date(b.date));
  let cycleStart = new Date(sorted[0].date);
  let cycleCount = 0;
  for (const w of sorted) {
    const wDate = new Date(w.date);
    if ((wDate - cycleStart) / 86400000 >= 7) { cycleStart = wDate; cycleCount = 1; }
    else cycleCount++;
  }
  const endsAt = cycleStart.getTime() + 7 * 86400000;
  if (now >= endsAt) return none;
  const limitReached = cycleCount >= maxPerWeek;
  return { limitReached, cycleCount, cycleEndsAt: limitReached ? new Date(endsAt).toISOString() : null };
}
module.exports = {
  calculateREE,
  calculateREE_KatchMcArdle,
  calculateFFM,
  calculateTDEE,
  calculateCalorieTarget,
  calculateMacros,
  calculateWeeklyWeightTarget,
  calculateExerciseCalories,
  calculateBMI,
  classifyBMI,
  getHealthyWeightRange,
  generateBMIAnalysis,
  estimateNutrition,
  estimator,
  FOOD_DB,
  generateWorkoutPlan,
  getSleepRecommendation,
  calculateCycleStatus,
};
