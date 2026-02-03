import { DriverProfile, DriverAgeCategory, DriverPersonality } from '../types';
import { generateId, weightedRandom, gaussianRandom, clamp } from '../utils/math';

// Probability of each personality based on age category
// Not all young drivers are aggressive, not all elderly are cautious!
const PERSONALITY_PROBABILITIES: Record<DriverAgeCategory, Record<DriverPersonality, number>> = {
  [DriverAgeCategory.YOUNG]: {
    [DriverPersonality.AGGRESSIVE]: 0.35,
    [DriverPersonality.NORMAL]: 0.45,
    [DriverPersonality.CAUTIOUS]: 0.20
  },
  [DriverAgeCategory.MIDDLE]: {
    [DriverPersonality.AGGRESSIVE]: 0.20,
    [DriverPersonality.NORMAL]: 0.60,
    [DriverPersonality.CAUTIOUS]: 0.20
  },
  [DriverAgeCategory.ELDERLY]: {
    [DriverPersonality.AGGRESSIVE]: 0.10,
    [DriverPersonality.NORMAL]: 0.40,
    [DriverPersonality.CAUTIOUS]: 0.50
  }
};

// Age category distribution
const AGE_WEIGHTS: Record<DriverAgeCategory, number> = {
  [DriverAgeCategory.YOUNG]: 0.20,
  [DriverAgeCategory.MIDDLE]: 0.60,
  [DriverAgeCategory.ELDERLY]: 0.20
};

export function createDriver(
  ageCategory?: DriverAgeCategory,
  personality?: DriverPersonality
): DriverProfile {
  const age = ageCategory ?? weightedRandom(AGE_WEIGHTS);
  const pers = personality ?? weightedRandom(PERSONALITY_PROBABILITIES[age]);

  return {
    id: generateId(),
    ageCategory: age,
    personality: pers,
    speedTendency: calculateSpeedTendency(age, pers),
    followingDistanceFactor: calculateFollowingDistance(age, pers),
    reactionTimeMultiplier: calculateReactionTime(age, pers),
    laneChangeAggressiveness: calculateLaneChangeAggression(age, pers),
    ruleCompliance: calculateRuleCompliance(age, pers)
  };
}

function calculateSpeedTendency(age: DriverAgeCategory, personality: DriverPersonality): number {
  // Base values by personality
  const baseValues: Record<DriverPersonality, number> = {
    [DriverPersonality.AGGRESSIVE]: 1.15,
    [DriverPersonality.NORMAL]: 1.0,
    [DriverPersonality.CAUTIOUS]: 0.85
  };

  // Age modifiers
  const ageModifiers: Record<DriverAgeCategory, number> = {
    [DriverAgeCategory.YOUNG]: 0.05,
    [DriverAgeCategory.MIDDLE]: 0,
    [DriverAgeCategory.ELDERLY]: -0.05
  };

  const base = baseValues[personality] + ageModifiers[age];
  // Add individual variation (gaussian, stddev ~5%)
  return clamp(gaussianRandom(base, 0.05), 0.7, 1.3);
}

function calculateFollowingDistance(age: DriverAgeCategory, personality: DriverPersonality): number {
  // Higher = keeps more distance
  const baseValues: Record<DriverPersonality, number> = {
    [DriverPersonality.AGGRESSIVE]: 0.7,
    [DriverPersonality.NORMAL]: 1.0,
    [DriverPersonality.CAUTIOUS]: 1.3
  };

  const ageModifiers: Record<DriverAgeCategory, number> = {
    [DriverAgeCategory.YOUNG]: -0.1,
    [DriverAgeCategory.MIDDLE]: 0,
    [DriverAgeCategory.ELDERLY]: 0.1
  };

  const base = baseValues[personality] + ageModifiers[age];
  return clamp(gaussianRandom(base, 0.1), 0.5, 1.8);
}

function calculateReactionTime(age: DriverAgeCategory, personality: DriverPersonality): number {
  // Multiplier on base reaction time (higher = slower)
  const ageValues: Record<DriverAgeCategory, number> = {
    [DriverAgeCategory.YOUNG]: 0.9,
    [DriverAgeCategory.MIDDLE]: 1.0,
    [DriverAgeCategory.ELDERLY]: 1.3
  };

  const personalityModifiers: Record<DriverPersonality, number> = {
    [DriverPersonality.AGGRESSIVE]: -0.1, // More alert
    [DriverPersonality.NORMAL]: 0,
    [DriverPersonality.CAUTIOUS]: 0.1 // More hesitant
  };

  const base = ageValues[age] + personalityModifiers[personality];
  return clamp(gaussianRandom(base, 0.15), 0.6, 2.0);
}

function calculateLaneChangeAggression(age: DriverAgeCategory, personality: DriverPersonality): number {
  // Higher = more likely to change lanes
  const baseValues: Record<DriverPersonality, number> = {
    [DriverPersonality.AGGRESSIVE]: 1.4,
    [DriverPersonality.NORMAL]: 1.0,
    [DriverPersonality.CAUTIOUS]: 0.6
  };

  const ageModifiers: Record<DriverAgeCategory, number> = {
    [DriverAgeCategory.YOUNG]: 0.15,
    [DriverAgeCategory.MIDDLE]: 0,
    [DriverAgeCategory.ELDERLY]: -0.15
  };

  const base = baseValues[personality] + ageModifiers[age];
  return clamp(gaussianRandom(base, 0.1), 0.3, 1.8);
}

function calculateRuleCompliance(age: DriverAgeCategory, personality: DriverPersonality): number {
  // 0-1, probability of following rules
  const baseValues: Record<DriverPersonality, number> = {
    [DriverPersonality.AGGRESSIVE]: 0.6,
    [DriverPersonality.NORMAL]: 0.85,
    [DriverPersonality.CAUTIOUS]: 0.95
  };

  const ageModifiers: Record<DriverAgeCategory, number> = {
    [DriverAgeCategory.YOUNG]: -0.1,
    [DriverAgeCategory.MIDDLE]: 0,
    [DriverAgeCategory.ELDERLY]: 0.05
  };

  const base = baseValues[personality] + ageModifiers[age];
  return clamp(gaussianRandom(base, 0.08), 0.3, 1.0);
}
