// Core type definitions

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export enum VehicleCategory {
  CAR = 'car',
  VAN = 'van',
  LORRY = 'lorry',
  COACH = 'coach',
  MOTORBIKE = 'motorbike',
  CAR_WITH_TRAILER = 'car_with_trailer',
  EMERGENCY = 'emergency'
}

export enum DriverAgeCategory {
  YOUNG = 'young',
  MIDDLE = 'middle',
  ELDERLY = 'elderly'
}

export enum DriverPersonality {
  AGGRESSIVE = 'aggressive',
  NORMAL = 'normal',
  CAUTIOUS = 'cautious'
}

export interface VehicleTypeSpec {
  category: VehicleCategory;
  name: string;
  lengthMeters: number;
  widthMeters: number;
  maxSpeedMph: number;
  accelerationMps2: number;
  decelerationMps2: number;
  baseReactionTimeMs: number;
  isHGV: boolean;
  canUseOuterLane: boolean;
  color: string;
}

export interface DriverProfile {
  id: string;
  ageCategory: DriverAgeCategory;
  personality: DriverPersonality;
  speedTendency: number;
  followingDistanceFactor: number;
  reactionTimeMultiplier: number;
  laneChangeAggressiveness: number;
  ruleCompliance: number;
}

export interface LaneChangeIntent {
  targetLane: number;
  reason: 'overtaking' | 'merging' | 'exiting' | 'emergency_yield' | 'returning' | 'lane_closure';
  urgency: number;
  startTime: number;
}

export interface Vehicle {
  id: string;
  typeSpec: VehicleTypeSpec;
  driver: DriverProfile;
  laneIndex: number;
  position: number;
  currentSpeedMps: number;
  targetSpeedMps: number;
  laneChangeIntent: LaneChangeIntent | null;
  laneChangeProgress: number;
  isIndicating: 'left' | 'right' | null;
  isYieldingToEmergency: boolean;
  isEmergencyActive: boolean;
  distanceTravelled: number;
  timeInSimulation: number;
  // Collision state
  hasCrashed: boolean;
  isBraking: boolean;
  lastReactionTime: number; // When the driver last "saw" the situation
  // Multi-row and slip road state
  rowIndex: number;                    // Which row the vehicle is on
  isExiting: boolean;                  // Vehicle committed to taking an exit
  exitTargetSlipId: string | null;     // ID of the off-slip being used
  enteredViaSlipId: string | null;     // Track origin for statistics
  // Lane change tracking
  lastLaneChangeTime: number;          // When the last lane change completed
  previousLaneIndex: number;           // The lane before the last change
}

export interface Lane {
  index: number;
  widthMeters: number;
  isHGVAllowed: boolean;
  isClosed: boolean;
  closureStartPosition: number | null;
  closureEndPosition: number | null;
}

export interface SlipRoad {
  id: string;
  type: 'entry' | 'exit';
  position: number;
  length: number;
  targetLaneIndex: number;
}

// Enhanced slip road config for functional junctions
export interface SlipRoadConfig {
  id: string;
  type: 'entry' | 'exit';
  startPosition: number;      // Where the slip road begins
  length: number;             // Length of the slip road
  spawnRate?: number;         // For entry: vehicles per minute
  exitProbability?: number;   // For exit: probability a vehicle will exit (0-1)
}

// Junction containing paired off-slip and on-slip
export interface Junction {
  id: string;
  positionOnRoad: number;     // 1D position along the road
  offSlip: SlipRoadConfig;    // Exit comes before entry (UK style)
  onSlip: SlipRoadConfig;     // Entry follows exit
}

// Road row configuration for multi-row layout
export interface RoadRowConfig {
  rowLength: number;          // Length of each row in meters
  rowCount: number;           // Number of rows needed
  rowSpacing: number;         // Vertical spacing between rows in pixels
  totalLength: number;        // Total road length
}

export interface Road {
  id: string;
  lanes: Lane[];
  speedLimitMph: number;
  lengthMeters: number;
  slipRoads: SlipRoad[];
  junctions: Junction[];      // Functional junctions with entry/exit
}

export interface SimulationConfig {
  tickRateHz: number;
  timeScale: number;
  trafficDensity: number;             // Multiplier for entry rate (renamed from density)
  vehicleSpawnRate: number;
  maxVehicles: number;
  roadLengthKm: number;
  laneCount: number;
  speedLimitMph: number;
  enforceSpeedLimits: boolean;
  allowUndertaking: boolean;
  hgvLaneRestrictions: boolean;
  emergencyFrequencyPerHour: number;
  // Multi-row and junction config
  junctionCount: number;              // Number of junctions (default 4)
  baseOnSlipSpawnRate: number;        // Base spawn rate per on-slip per minute
  baseExitProbability: number;        // Base probability a vehicle exits at each off-slip
  initialVehicleCount: number;        // Number of vehicles to spawn on reset
}

export interface SimulationStats {
  vehicleCount: number;
  avgSpeedMph: number;
  throughputPerMinute: number;
  laneUtilization: number[];
}
