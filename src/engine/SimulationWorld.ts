import { Vehicle, Road, SimulationStats, SimulationConfig, RoadRowConfig } from '../types';
import { createRoad } from '../models/Road';
import { mpsToMph } from '../utils/math';
import { calculateRowConfig } from '../utils/roadGeometry';

export interface CollisionRecord {
  position: number;
  laneIndex: number;
  time: number;
}

export class SimulationWorld {
  public road: Road;
  public vehicles: Map<string, Vehicle> = new Map();
  private vehiclesByLane: Map<number, Vehicle[]> = new Map();
  public rowConfig: RoadRowConfig;

  // Statistics tracking
  private vehiclesExited: number = 0;
  private exitTimes: number[] = [];
  private exitsBySlip: Map<string, number> = new Map();
  private entriesBySlip: Map<string, number> = new Map();

  // Collision tracking
  private collisionCount: number = 0;
  private lastCollision: CollisionRecord | null = null;

  constructor(config: SimulationConfig, canvasWidth: number = 1600) {
    this.road = createRoad(config);
    this.rowConfig = calculateRowConfig(this.road.lengthMeters, canvasWidth, 8);
    this.rebuildLaneIndex();
  }

  public addVehicle(vehicle: Vehicle): void {
    this.vehicles.set(vehicle.id, vehicle);
    this.addToLaneIndex(vehicle);
  }

  public removeVehicle(vehicleId: string): void {
    const vehicle = this.vehicles.get(vehicleId);
    if (vehicle) {
      this.removeFromLaneIndex(vehicle);
      this.vehicles.delete(vehicleId);
      this.vehiclesExited++;
      this.exitTimes.push(Date.now());
    }
  }

  public getVehicle(id: string): Vehicle | undefined {
    return this.vehicles.get(id);
  }

  public getAllVehicles(): Vehicle[] {
    return Array.from(this.vehicles.values());
  }

  public getVehiclesInLane(laneIndex: number): Vehicle[] {
    return this.vehiclesByLane.get(laneIndex) ?? [];
  }

  public getVehicleAhead(vehicle: Vehicle): Vehicle | null {
    const laneVehicles = this.getVehiclesInLane(vehicle.laneIndex);
    let closest: Vehicle | null = null;
    let closestDist = Infinity;
    const totalLength = this.road.lengthMeters;

    for (const other of laneVehicles) {
      if (other.id === vehicle.id) continue;

      // Calculate direct distance
      let dist = other.position - vehicle.position;

      // If negative, the other vehicle might be "ahead" via wrap-around
      // e.g., vehicle at 4900m, other at 50m on a 5000m road = 150m ahead
      if (dist < 0) {
        dist = totalLength + dist; // wrap-around distance
      }

      if (dist > 0 && dist < closestDist) {
        closestDist = dist;
        closest = other;
      }
    }

    return closest;
  }

  public getVehicleBehind(vehicle: Vehicle): Vehicle | null {
    const laneVehicles = this.getVehiclesInLane(vehicle.laneIndex);
    let closest: Vehicle | null = null;
    let closestDist = Infinity;
    const totalLength = this.road.lengthMeters;

    for (const other of laneVehicles) {
      if (other.id === vehicle.id) continue;

      // Calculate direct distance behind
      let dist = vehicle.position - other.position;

      // If negative, the other vehicle might be "behind" via wrap-around
      // e.g., vehicle at 50m, other at 4900m on a 5000m road = 150m behind
      if (dist < 0) {
        dist = totalLength + dist; // wrap-around distance
      }

      if (dist > 0 && dist < closestDist) {
        closestDist = dist;
        closest = other;
      }
    }

    return closest;
  }

  public getVehicleAheadInLane(position: number, laneIndex: number, excludeId?: string): Vehicle | null {
    const laneVehicles = this.getVehiclesInLane(laneIndex);
    let closest: Vehicle | null = null;
    let closestDist = Infinity;
    const totalLength = this.road.lengthMeters;

    for (const vehicle of laneVehicles) {
      if (vehicle.id === excludeId) continue;

      // Calculate direct distance
      let dist = vehicle.position - position;

      // If negative, the vehicle might be "ahead" via wrap-around
      if (dist < 0) {
        dist = totalLength + dist;
      }

      if (dist > 0 && dist < closestDist) {
        closestDist = dist;
        closest = vehicle;
      }
    }

    return closest;
  }

  public getVehicleBehindInLane(position: number, laneIndex: number, excludeId?: string): Vehicle | null {
    const laneVehicles = this.getVehiclesInLane(laneIndex);
    let closest: Vehicle | null = null;
    let closestDist = Infinity;
    const totalLength = this.road.lengthMeters;

    for (const vehicle of laneVehicles) {
      if (vehicle.id === excludeId) continue;

      // Calculate direct distance behind
      let dist = position - vehicle.position;

      // If negative, the vehicle might be "behind" via wrap-around
      if (dist < 0) {
        dist = totalLength + dist;
      }

      if (dist > 0 && dist < closestDist) {
        closestDist = dist;
        closest = vehicle;
      }
    }

    return closest;
  }

  public getEmergencyVehicles(): Vehicle[] {
    return this.getAllVehicles().filter(v => v.isEmergencyActive);
  }

  public updateVehicleLane(vehicle: Vehicle, newLane: number): void {
    this.removeFromLaneIndex(vehicle);
    vehicle.laneIndex = newLane;
    this.addToLaneIndex(vehicle);
  }

  public getStats(): SimulationStats {
    const vehicles = this.getAllVehicles();
    const laneUtilization: number[] = [];

    for (let i = 0; i < this.road.lanes.length; i++) {
      laneUtilization.push(this.getVehiclesInLane(i).length);
    }

    const avgSpeed = vehicles.length > 0
      ? vehicles.reduce((sum, v) => sum + mpsToMph(v.currentSpeedMps), 0) / vehicles.length
      : 0;

    // Calculate throughput (vehicles per minute in last minute)
    const oneMinuteAgo = Date.now() - 60000;
    const recentExits = this.exitTimes.filter(t => t > oneMinuteAgo).length;

    return {
      vehicleCount: vehicles.length,
      avgSpeedMph: avgSpeed,
      throughputPerMinute: recentExits,
      laneUtilization
    };
  }

  public reset(config: SimulationConfig, canvasWidth: number = 1600): void {
    this.vehicles.clear();
    this.vehiclesByLane.clear();
    this.road = createRoad(config);
    this.rowConfig = calculateRowConfig(this.road.lengthMeters, canvasWidth, 8);
    this.vehiclesExited = 0;
    this.exitTimes = [];
    this.exitsBySlip.clear();
    this.entriesBySlip.clear();
    this.collisionCount = 0;
    this.lastCollision = null;
    this.rebuildLaneIndex();
  }

  public updateRowConfig(canvasWidth: number): void {
    this.rowConfig = calculateRowConfig(this.road.lengthMeters, canvasWidth, 8);
  }

  public recordSlipExit(slipId: string): void {
    const current = this.exitsBySlip.get(slipId) ?? 0;
    this.exitsBySlip.set(slipId, current + 1);
  }

  public recordSlipEntry(slipId: string): void {
    const current = this.entriesBySlip.get(slipId) ?? 0;
    this.entriesBySlip.set(slipId, current + 1);
  }

  public getSlipStats(): { entries: Map<string, number>; exits: Map<string, number> } {
    return {
      entries: new Map(this.entriesBySlip),
      exits: new Map(this.exitsBySlip)
    };
  }

  public recordCollision(position: number, laneIndex: number, time: number): void {
    this.collisionCount++;
    this.lastCollision = { position, laneIndex, time };
  }

  public getCollisionCount(): number {
    return this.collisionCount;
  }

  public getLastCollision(): CollisionRecord | null {
    return this.lastCollision;
  }

  private rebuildLaneIndex(): void {
    this.vehiclesByLane.clear();
    for (let i = 0; i < this.road.lanes.length; i++) {
      this.vehiclesByLane.set(i, []);
    }
  }

  private addToLaneIndex(vehicle: Vehicle): void {
    const laneVehicles = this.vehiclesByLane.get(vehicle.laneIndex);
    if (laneVehicles) {
      laneVehicles.push(vehicle);
    }
  }

  private removeFromLaneIndex(vehicle: Vehicle): void {
    const laneVehicles = this.vehiclesByLane.get(vehicle.laneIndex);
    if (laneVehicles) {
      const index = laneVehicles.indexOf(vehicle);
      if (index !== -1) {
        laneVehicles.splice(index, 1);
      }
    }
  }
}
