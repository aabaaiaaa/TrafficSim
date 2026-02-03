import { VehicleCategory, VehicleTypeSpec } from '../types';

export const VEHICLE_SPECS: Record<VehicleCategory, VehicleTypeSpec> = {
  [VehicleCategory.CAR]: {
    category: VehicleCategory.CAR,
    name: 'Car',
    lengthMeters: 4.5,
    widthMeters: 1.8,
    maxSpeedMph: 120,
    accelerationMps2: 3.5,
    decelerationMps2: 7.0,
    baseReactionTimeMs: 250,
    isHGV: false,
    canUseOuterLane: true,
    color: '#3498db'
  },
  [VehicleCategory.VAN]: {
    category: VehicleCategory.VAN,
    name: 'Van',
    lengthMeters: 5.5,
    widthMeters: 2.0,
    maxSpeedMph: 100,
    accelerationMps2: 2.5,
    decelerationMps2: 6.0,
    baseReactionTimeMs: 300,
    isHGV: false,
    canUseOuterLane: true,
    color: '#f39c12'
  },
  [VehicleCategory.LORRY]: {
    category: VehicleCategory.LORRY,
    name: 'Lorry (HGV)',
    lengthMeters: 16.5,
    widthMeters: 2.5,
    maxSpeedMph: 60,
    accelerationMps2: 1.2,
    decelerationMps2: 4.0,
    baseReactionTimeMs: 400,
    isHGV: true,
    canUseOuterLane: false,
    color: '#e74c3c'
  },
  [VehicleCategory.COACH]: {
    category: VehicleCategory.COACH,
    name: 'Coach',
    lengthMeters: 12.0,
    widthMeters: 2.5,
    maxSpeedMph: 70,
    accelerationMps2: 1.5,
    decelerationMps2: 4.5,
    baseReactionTimeMs: 350,
    isHGV: false,
    canUseOuterLane: true,
    color: '#9b59b6'
  },
  [VehicleCategory.MOTORBIKE]: {
    category: VehicleCategory.MOTORBIKE,
    name: 'Motorbike',
    lengthMeters: 2.2,
    widthMeters: 0.8,
    maxSpeedMph: 140,
    accelerationMps2: 5.0,
    decelerationMps2: 8.0,
    baseReactionTimeMs: 200,
    isHGV: false,
    canUseOuterLane: true,
    color: '#1abc9c'
  },
  [VehicleCategory.CAR_WITH_TRAILER]: {
    category: VehicleCategory.CAR_WITH_TRAILER,
    name: 'Car with Trailer',
    lengthMeters: 8.0,
    widthMeters: 2.2,
    maxSpeedMph: 60,
    accelerationMps2: 2.0,
    decelerationMps2: 5.0,
    baseReactionTimeMs: 350,
    isHGV: false,
    canUseOuterLane: true,
    color: '#34495e'
  },
  [VehicleCategory.EMERGENCY]: {
    category: VehicleCategory.EMERGENCY,
    name: 'Emergency Vehicle',
    lengthMeters: 5.5,
    widthMeters: 2.0,
    maxSpeedMph: 140,
    accelerationMps2: 4.0,
    decelerationMps2: 7.5,
    baseReactionTimeMs: 150,
    isHGV: false,
    canUseOuterLane: true,
    color: '#ffffff'
  }
};

// Probability weights for spawning each vehicle type (excluding emergency)
export const VEHICLE_SPAWN_WEIGHTS: Partial<Record<VehicleCategory, number>> = {
  [VehicleCategory.CAR]: 0.55,
  [VehicleCategory.VAN]: 0.18,
  [VehicleCategory.LORRY]: 0.12,
  [VehicleCategory.COACH]: 0.05,
  [VehicleCategory.MOTORBIKE]: 0.07,
  [VehicleCategory.CAR_WITH_TRAILER]: 0.03
};
