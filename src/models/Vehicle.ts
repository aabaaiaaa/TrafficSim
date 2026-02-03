import { Vehicle, VehicleCategory, Lane } from '../types';
import { VEHICLE_SPECS, VEHICLE_SPAWN_WEIGHTS } from '../config/VehicleSpecs';
import { createDriver } from './Driver';
import { generateId, weightedRandom, mphToMps, randomRange } from '../utils/math';

/**
 * Get a valid vehicle category for a specific lane, respecting restrictions
 */
export function getValidVehicleCategory(lane: Lane, laneCount: number, hgvRestrictions: boolean): VehicleCategory {
  const isOuterLane = lane.index === laneCount - 1 && laneCount >= 3;

  // If this is the outer lane with restrictions, filter out HGVs
  if (isOuterLane && hgvRestrictions) {
    const filteredWeights: Partial<Record<VehicleCategory, number>> = {};
    for (const [category, weight] of Object.entries(VEHICLE_SPAWN_WEIGHTS)) {
      const spec = VEHICLE_SPECS[category as VehicleCategory];
      if (spec.canUseOuterLane) {
        filteredWeights[category as VehicleCategory] = weight;
      }
    }
    return weightedRandom(filteredWeights as Record<VehicleCategory, number>);
  }

  return weightedRandom(VEHICLE_SPAWN_WEIGHTS as Record<VehicleCategory, number>);
}

export function createVehicle(
  laneIndex: number,
  position: number,
  speedLimitMph: number,
  category?: VehicleCategory
): Vehicle {
  const vehicleCategory = category ?? weightedRandom(VEHICLE_SPAWN_WEIGHTS as Record<VehicleCategory, number>);
  const typeSpec = VEHICLE_SPECS[vehicleCategory];
  const driver = createDriver();

  // Calculate appropriate initial speed based on:
  // 1. The speed limit
  // 2. The vehicle's max speed capability
  // 3. The driver's speed tendency
  // 4. Some random variation (not everyone enters at exactly the limit)

  const vehicleMaxSpeed = typeSpec.maxSpeedMph;
  const driverDesiredSpeed = speedLimitMph * driver.speedTendency;
  const cappedDesiredSpeed = Math.min(driverDesiredSpeed, vehicleMaxSpeed);

  // Entry speed: 70-100% of their desired speed (accelerating up to speed)
  const entrySpeedFactor = randomRange(0.7, 1.0);
  const initialSpeedMph = cappedDesiredSpeed * entrySpeedFactor;

  return {
    id: generateId(),
    typeSpec,
    driver,
    laneIndex,
    position,
    currentSpeedMps: mphToMps(initialSpeedMph),
    targetSpeedMps: mphToMps(cappedDesiredSpeed),
    laneChangeIntent: null,
    laneChangeProgress: 0,
    isIndicating: null,
    isYieldingToEmergency: false,
    isEmergencyActive: vehicleCategory === VehicleCategory.EMERGENCY,
    distanceTravelled: 0,
    timeInSimulation: 0,
    hasCrashed: false,
    isBraking: false,
    lastReactionTime: 0,
    rowIndex: 0,
    isExiting: false,
    exitTargetSlipId: null,
    enteredViaSlipId: null,
    lastLaneChangeTime: 0,
    previousLaneIndex: laneIndex
  };
}

export function createEmergencyVehicle(laneIndex: number, position: number): Vehicle {
  const typeSpec = VEHICLE_SPECS[VehicleCategory.EMERGENCY];
  const driver = createDriver();
  // Emergency drivers are highly skilled
  driver.reactionTimeMultiplier = 0.6;
  driver.speedTendency = 1.1; // Drive at normal-ish speed
  driver.ruleCompliance = 1.0;

  return {
    id: generateId(),
    typeSpec,
    driver,
    laneIndex,
    position,
    currentSpeedMps: mphToMps(60),
    targetSpeedMps: mphToMps(70),
    laneChangeIntent: null,
    laneChangeProgress: 0,
    isIndicating: null,
    isYieldingToEmergency: false,
    isEmergencyActive: false, // Not active - behaves like normal traffic
    distanceTravelled: 0,
    timeInSimulation: 0,
    hasCrashed: false,
    isBraking: false,
    lastReactionTime: 0,
    rowIndex: 0,
    isExiting: false,
    exitTargetSlipId: null,
    enteredViaSlipId: null,
    lastLaneChangeTime: 0,
    previousLaneIndex: laneIndex
  };
}

export function getVehicleFrontPosition(vehicle: Vehicle): number {
  return vehicle.position + vehicle.typeSpec.lengthMeters / 2;
}

export function getVehicleRearPosition(vehicle: Vehicle): number {
  return vehicle.position - vehicle.typeSpec.lengthMeters / 2;
}

export function getStoppingDistance(vehicle: Vehicle): number {
  const speed = vehicle.currentSpeedMps;
  const reactionTime = vehicle.typeSpec.baseReactionTimeMs * vehicle.driver.reactionTimeMultiplier / 1000;
  const deceleration = vehicle.typeSpec.decelerationMps2;

  // d = v*t + v^2/(2*a)
  return speed * reactionTime + (speed * speed) / (2 * deceleration);
}
