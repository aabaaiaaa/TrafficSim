import { SimulationConfig } from '../types';

export const DEFAULT_CONFIG: SimulationConfig = {
  tickRateHz: 60,
  timeScale: 1.0,
  trafficDensity: 1.0,  // Entry rate multiplier (1.0 = 100%)
  vehicleSpawnRate: 0,  // No longer used - spawning via slip roads only
  maxVehicles: 800,
  roadLengthKm: 5,      // 5km road
  laneCount: 3,
  speedLimitMph: 70,
  enforceSpeedLimits: true,
  allowUndertaking: false,
  hgvLaneRestrictions: true,
  emergencyFrequencyPerHour: 2,
  // Multi-row and junction config
  junctionCount: 4,
  baseOnSlipSpawnRate: 60,    // vehicles per minute per on-slip at rate 1.0
  baseExitProbability: 0.15,  // 15% exit at each off-slip
  initialVehicleCount: 0      // Vehicles to pre-populate on reset
};
