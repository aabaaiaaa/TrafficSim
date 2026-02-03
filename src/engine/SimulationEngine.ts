import { SimulationConfig, Vehicle, SlipRoadConfig, VehicleCategory } from '../types';
import { SimulationWorld } from './SimulationWorld';
import { createVehicle, createEmergencyVehicle, getValidVehicleCategory } from '../models/Vehicle';
import { mphToMps, clamp } from '../utils/math';
import { closeLane, openLane } from '../models/Road';
import { positionToRow } from '../utils/roadGeometry';

export class SimulationEngine {
  public world: SimulationWorld;
  private config: SimulationConfig;
  private isRunning: boolean = false;
  private simulationTime: number = 0;
  private lastEmergencyTime: number = 0;
  private slipSpawnTimes: Map<string, number> = new Map();
  private cooldownEndTime: number = 0;  // Time when cooldown ends
  private readonly MINIMUM_COOLDOWN_SECONDS = 3;  // Minimum cooldown duration
  private readonly COOLDOWN_EXTENSION_SECONDS = 1;  // How much to extend when conflicts detected
  private lastConflictCheckTime: number = 0;

  constructor(config: SimulationConfig) {
    this.config = { ...config };
    this.world = new SimulationWorld(config);
  }

  public start(): void {
    this.isRunning = true;
  }

  public pause(): void {
    this.isRunning = false;
  }

  public toggle(): void {
    this.isRunning = !this.isRunning;
  }

  public reset(): void {
    this.world.reset(this.config);
    this.simulationTime = 0;
    this.lastEmergencyTime = 0;
    this.slipSpawnTimes.clear();
    this.cooldownEndTime = 0;

    // Spawn initial vehicles distributed across the road
    this.spawnInitialVehicles();
  }

  private spawnInitialVehicles(): void {
    const count = this.config.initialVehicleCount;
    if (count <= 0) return;

    const roadLength = this.world.road.lengthMeters;
    const laneCount = this.config.laneCount;
    const rowConfig = this.world.rowConfig;

    // Distribute vehicles evenly across the road
    const spacing = roadLength / count;

    for (let i = 0; i < count; i++) {
      // Position with some randomness
      const basePosition = i * spacing;
      const position = basePosition + Math.random() * spacing * 0.5;

      // Random lane (weighted towards lane 0 for realism)
      const laneRandom = Math.random();
      let laneIndex: number;
      if (laneRandom < 0.5) {
        laneIndex = 0; // 50% in slow lane
      } else if (laneRandom < 0.8) {
        laneIndex = Math.min(1, laneCount - 1); // 30% in middle
      } else {
        laneIndex = Math.min(2, laneCount - 1); // 20% in fast lane
      }

      const lane = this.world.road.lanes[laneIndex];
      const category = getValidVehicleCategory(lane, laneCount, this.config.hgvLaneRestrictions);
      const vehicle = createVehicle(laneIndex, position, this.config.speedLimitMph, category);

      // Set row index
      const rowPos = positionToRow(position, rowConfig.rowLength, rowConfig.rowCount);
      vehicle.rowIndex = rowPos.rowIndex;

      // Start at cruising speed (not merging speed)
      vehicle.currentSpeedMps = vehicle.targetSpeedMps * (0.9 + Math.random() * 0.1);

      this.world.addVehicle(vehicle);
    }

    // Start cooldown period to allow vehicles to settle
    this.cooldownEndTime = this.simulationTime + this.MINIMUM_COOLDOWN_SECONDS;
  }

  public isInCooldown(): boolean {
    return this.simulationTime < this.cooldownEndTime;
  }

  public getCooldownRemaining(): number {
    return Math.max(0, this.cooldownEndTime - this.simulationTime);
  }

  /**
   * Check if any vehicles are in a potential collision state (too close together).
   * If conflicts are found during cooldown, extend the cooldown period.
   */
  private checkAndExtendCooldown(): void {
    if (!this.isInCooldown()) return;

    // Only check every 0.5 seconds to avoid excessive computation
    if (this.simulationTime - this.lastConflictCheckTime < 0.5) return;
    this.lastConflictCheckTime = this.simulationTime;

    const hasConflicts = this.detectPotentialCollisions();

    if (hasConflicts) {
      // Extend cooldown
      this.cooldownEndTime = this.simulationTime + this.COOLDOWN_EXTENSION_SECONDS;
    }
  }

  /**
   * Check if any vehicles would collide (gap <= safe threshold).
   * Returns true if potential collisions exist.
   */
  private detectPotentialCollisions(): boolean {
    const vehicles = this.world.getAllVehicles();
    const totalLength = this.world.road.lengthMeters;
    const safeGapThreshold = 5; // Meters - minimum safe gap

    for (const vehicle of vehicles) {
      const vehicleAhead = this.world.getVehicleAhead(vehicle);
      if (!vehicleAhead) continue;

      // Calculate gap accounting for wrap-around
      let rawDist = vehicleAhead.position - vehicle.position;
      if (rawDist < 0) {
        rawDist = totalLength + rawDist;
      }

      // Gap from front of this vehicle to rear of vehicle ahead
      const gap = rawDist -
                  (vehicle.typeSpec.lengthMeters / 2) -
                  (vehicleAhead.typeSpec.lengthMeters / 2);

      // If gap is less than safe threshold, we have a potential collision
      if (gap < safeGapThreshold) {
        return true;
      }
    }

    return false;
  }

  public setConfig(config: Partial<SimulationConfig>): void {
    this.config = { ...this.config, ...config };
    if (config.laneCount !== undefined || config.roadLengthKm !== undefined) {
      this.world.reset(this.config);
    }
  }

  public getConfig(): SimulationConfig {
    return { ...this.config };
  }

  public update(deltaTimeMs: number): void {
    if (!this.isRunning) return;

    const dt = (deltaTimeMs / 1000) * this.config.timeScale;
    this.simulationTime += dt;

    // Spawn vehicles from slip roads
    this.spawnVehiclesFromSlipRoads();

    // Handle exit decisions at off-slips
    this.handleExitDecisions();

    // Update all vehicles
    const vehicles = this.world.getAllVehicles();
    for (const vehicle of vehicles) {
      if (!vehicle.hasCrashed) {
        this.updateVehicleDecisions(vehicle, dt);
      }
      this.updateVehiclePhysics(vehicle, dt);
      this.updateLaneChange(vehicle, dt);
    }

    // Check if cooldown needs extending (vehicles still too close)
    this.checkAndExtendCooldown();

    // Check for collisions (skipped during cooldown)
    this.detectAndHandleCollisions();

    // Handle emergency vehicle responses
    this.handleEmergencyResponses();

    // Process exiting vehicles and handle row wrapping
    this.processExitingVehicles();
    this.handleRowWrapping();
  }

  private spawnVehiclesFromSlipRoads(): void {
    const junctions = this.world.road.junctions;

    for (const junction of junctions) {
      const onSlip = junction.onSlip;
      const lastSpawn = this.slipSpawnTimes.get(onSlip.id) ?? 0;
      const timeSinceLastSpawn = this.simulationTime - lastSpawn;
      const spawnRate = (onSlip.spawnRate ?? this.config.baseOnSlipSpawnRate) * this.config.trafficDensity;
      const spawnInterval = 60 / spawnRate;

      if (timeSinceLastSpawn >= spawnInterval && this.world.vehicles.size < this.config.maxVehicles) {
        if (this.canSpawnAtOnSlip(onSlip)) {
          this.spawnVehicleAtOnSlip(onSlip);
          this.slipSpawnTimes.set(onSlip.id, this.simulationTime);
        }
      }
    }

    // Spawn emergency vehicles occasionally
    const emergencyInterval = 3600 / this.config.emergencyFrequencyPerHour;
    if (this.simulationTime - this.lastEmergencyTime >= emergencyInterval) {
      this.spawnEmergencyVehicle();
      this.lastEmergencyTime = this.simulationTime;
    }
  }

  private canSpawnAtOnSlip(onSlip: SlipRoadConfig): boolean {
    const mergePosition = onSlip.startPosition + onSlip.length * 0.3;
    const lane = 0; // Slip roads merge into lane 0 (leftmost/slow lane)

    // Check safe zone around merge point
    const vehiclesInLane = this.world.getVehiclesInLane(lane);
    for (const vehicle of vehiclesInLane) {
      if (Math.abs(vehicle.position - mergePosition) < 60) {
        return false;
      }
    }
    return true;
  }

  private spawnVehicleAtOnSlip(onSlip: SlipRoadConfig): void {
    const spawnPosition = onSlip.startPosition;
    const lane = this.world.road.lanes[0];
    const category = getValidVehicleCategory(lane, this.config.laneCount, this.config.hgvLaneRestrictions);

    const vehicle = createVehicle(0, spawnPosition, this.config.speedLimitMph, category);
    vehicle.enteredViaSlipId = onSlip.id;

    // Merging vehicles start slower (joining from stationary or slow)
    vehicle.currentSpeedMps = mphToMps(30 + Math.random() * 20); // 30-50 mph initial

    // Calculate row index for this position
    const rowConfig = this.world.rowConfig;
    const rowPos = positionToRow(vehicle.position, rowConfig.rowLength, rowConfig.rowCount);
    vehicle.rowIndex = rowPos.rowIndex;

    this.world.addVehicle(vehicle);
    this.world.recordSlipEntry(onSlip.id);
  }

  private handleExitDecisions(): void {
    const vehicles = this.world.getAllVehicles();
    const junctions = this.world.road.junctions;

    for (const vehicle of vehicles) {
      if (vehicle.isExiting || vehicle.hasCrashed) continue;

      for (const junction of junctions) {
        const offSlip = junction.offSlip;
        const distanceToExit = offSlip.startPosition - vehicle.position;

        // Decision window: 500m to 200m before exit
        if (distanceToExit > 200 && distanceToExit < 500) {
          if (this.shouldVehicleExit(vehicle, offSlip)) {
            this.initiateExit(vehicle, offSlip);
            break;
          }
        }
      }
    }
  }

  private shouldVehicleExit(vehicle: Vehicle, offSlip: SlipRoadConfig): boolean {
    // Emergency vehicles and crashed vehicles don't exit
    if (vehicle.isEmergencyActive || vehicle.hasCrashed) return false;

    // Base probability modified by driver personality
    const baseProbability = offSlip.exitProbability ?? this.config.baseExitProbability;
    return Math.random() < baseProbability;
  }

  private initiateExit(vehicle: Vehicle, offSlip: SlipRoadConfig): void {
    vehicle.isExiting = true;
    vehicle.exitTargetSlipId = offSlip.id;

    // If not in lane 0, need to move left first
    if (vehicle.laneIndex > 0) {
      vehicle.laneChangeIntent = {
        targetLane: vehicle.laneIndex - 1,
        reason: 'exiting',
        urgency: 0.9,
        startTime: this.simulationTime
      };
      vehicle.isIndicating = 'left';
    }
  }

  private processExitingVehicles(): void {
    const vehicles = this.world.getAllVehicles();

    for (const vehicle of vehicles) {
      if (!vehicle.isExiting || !vehicle.exitTargetSlipId) continue;

      const offSlip = this.getOffSlipById(vehicle.exitTargetSlipId);
      if (!offSlip) continue;

      // Vehicle has passed the exit end while in lane 0
      const exitEndPosition = offSlip.startPosition + offSlip.length;
      if (vehicle.position > exitEndPosition && vehicle.laneIndex === 0) {
        // Remove vehicle (successfully exited)
        this.world.removeVehicle(vehicle.id);
        this.world.recordSlipExit(offSlip.id);
      }
    }
  }

  private getOffSlipById(slipId: string): SlipRoadConfig | null {
    for (const junction of this.world.road.junctions) {
      if (junction.offSlip.id === slipId) {
        return junction.offSlip;
      }
    }
    return null;
  }

  private handleRowWrapping(): void {
    const vehicles = this.world.getAllVehicles();
    const totalLength = this.world.road.lengthMeters;
    const rowConfig = this.world.rowConfig;

    for (const vehicle of vehicles) {
      // When position exceeds total road length, wrap back to start (loop)
      if (vehicle.position >= totalLength) {
        vehicle.position = vehicle.position % totalLength;

        // Update row index based on new position
        const rowPos = positionToRow(vehicle.position, rowConfig.rowLength, rowConfig.rowCount);
        vehicle.rowIndex = rowPos.rowIndex;
      }
    }
  }

  public spawnEmergencyVehicle(): void {
    const junctions = this.world.road.junctions;
    if (junctions.length === 0) return;

    // Pick a random on-slip to spawn at
    const spawnJunctionIndex = Math.floor(Math.random() * junctions.length);
    const spawnJunction = junctions[spawnJunctionIndex];
    const onSlip = spawnJunction.onSlip;

    // Check if we can spawn
    if (!this.canSpawnAtOnSlip(onSlip)) return;

    // Create emergency vehicle at on-slip position in lane 0
    const vehicle = createEmergencyVehicle(0, onSlip.startPosition);
    vehicle.enteredViaSlipId = onSlip.id;

    // Calculate row index
    const rowConfig = this.world.rowConfig;
    const rowPos = positionToRow(vehicle.position, rowConfig.rowLength, rowConfig.rowCount);
    vehicle.rowIndex = rowPos.rowIndex;

    // Pick a random exit junction that's further down the road
    const laterJunctions = junctions.filter((_, i) => i > spawnJunctionIndex);
    if (laterJunctions.length > 0) {
      const exitJunction = laterJunctions[Math.floor(Math.random() * laterJunctions.length)];
      vehicle.isExiting = true;
      vehicle.exitTargetSlipId = exitJunction.offSlip.id;
    }

    // Set intent to move to rightmost lane
    if (this.config.laneCount > 1) {
      vehicle.laneChangeIntent = {
        targetLane: 1,
        reason: 'overtaking',
        urgency: 0.5,
        startTime: this.simulationTime
      };
      vehicle.isIndicating = 'right';
    }

    this.world.addVehicle(vehicle);
    this.world.recordSlipEntry(onSlip.id);
  }

  private updateVehicleDecisions(vehicle: Vehicle, dt: number): void {
    vehicle.timeInSimulation += dt;

    // Clear enteredViaSlipId once vehicle has merged (traveled past slip road)
    if (vehicle.enteredViaSlipId) {
      const junction = this.world.road.junctions.find(j => j.onSlip.id === vehicle.enteredViaSlipId);
      if (junction) {
        const distanceFromSlipStart = vehicle.position - junction.onSlip.startPosition;
        if (distanceFromSlipStart > junction.onSlip.length) {
          vehicle.enteredViaSlipId = null;
        }
      }
    }

    // Determine target speed
    this.updateTargetSpeed(vehicle);

    // Evaluate lane change need
    if (!vehicle.laneChangeIntent) {
      this.evaluateLaneChange(vehicle);
    }
  }

  private updateTargetSpeed(vehicle: Vehicle): void {
    const driver = vehicle.driver;
    const speedLimit = this.config.speedLimitMph;

    let desiredSpeedMph = speedLimit * driver.speedTendency;
    desiredSpeedMph = Math.min(desiredSpeedMph, vehicle.typeSpec.maxSpeedMph);

    if (this.config.enforceSpeedLimits && Math.random() < driver.ruleCompliance) {
      desiredSpeedMph = Math.min(desiredSpeedMph, speedLimit);
    }

    if (vehicle.isEmergencyActive) {
      desiredSpeedMph = Math.min(110, vehicle.typeSpec.maxSpeedMph);
    }

    if (vehicle.isYieldingToEmergency) {
      desiredSpeedMph *= 0.6;
    }

    vehicle.targetSpeedMps = mphToMps(desiredSpeedMph);
  }

  private evaluateLaneChange(vehicle: Vehicle): void {
    if (vehicle.hasCrashed) return;

    const vehicleAhead = this.world.getVehicleAhead(vehicle);
    const road = this.world.road;
    const currentLane = vehicle.laneIndex;
    const isEmergencyVehicle = vehicle.typeSpec.category === VehicleCategory.EMERGENCY;
    const rightmostLane = this.config.laneCount - 1;

    // Lane change frequency based on driver personality
    // Aggressive drivers: ~10% chance per frame to consider lane change
    // Normal drivers: ~3% chance per frame
    // Cautious drivers: ~1% chance per frame
    // This is checked later for non-urgent lane changes (overtaking, returning)
    const laneChangeConsiderationChance = vehicle.driver.laneChangeAggressiveness * 0.1;

    // Prevent returning to previous lane too quickly (at least 8 seconds)
    // This prevents oscillating between lanes and makes lane changes more committed
    const minTimeSinceLastChange = 8;
    const timeSinceLastChange = this.simulationTime - vehicle.lastLaneChangeTime;

    // Emergency vehicles: check if approaching their exit - need to move left
    if (isEmergencyVehicle && vehicle.isExiting && vehicle.exitTargetSlipId) {
      const offSlip = this.getOffSlipById(vehicle.exitTargetSlipId);
      if (offSlip) {
        const distanceToExit = offSlip.startPosition - vehicle.position;
        // Start moving left when 400m from exit
        if (distanceToExit > 0 && distanceToExit < 400 && currentLane > 0) {
          const leftLane = currentLane - 1;
          if (this.canChangeLane(vehicle, leftLane)) {
            vehicle.laneChangeIntent = {
              targetLane: leftLane,
              reason: 'exiting',
              urgency: 0.8,
              startTime: this.simulationTime
            };
            vehicle.isIndicating = 'left';
            return;
          }
        }
      }
    }

    // Emergency vehicles: prefer rightmost lane (when not exiting soon)
    if (isEmergencyVehicle && currentLane < rightmostLane) {
      const offSlip = vehicle.exitTargetSlipId ? this.getOffSlipById(vehicle.exitTargetSlipId) : null;
      const distanceToExit = offSlip ? offSlip.startPosition - vehicle.position : Infinity;

      // Only move right if exit is far away (> 500m)
      if (distanceToExit > 500) {
        const rightLane = currentLane + 1;
        if (this.canChangeLane(vehicle, rightLane)) {
          vehicle.laneChangeIntent = {
            targetLane: rightLane,
            reason: 'overtaking',
            urgency: 0.5,
            startTime: this.simulationTime
          };
          vehicle.isIndicating = 'right';
          return;
        }
      }
    }

    // Check lane closure
    const lane = road.lanes[currentLane];
    if (lane.isClosed && lane.closureStartPosition !== null) {
      const distanceToClosure = lane.closureStartPosition - vehicle.position;
      if (distanceToClosure > 0 && distanceToClosure < 300) {
        const targetLane = currentLane > 0 ? currentLane - 1 : currentLane + 1;
        if (this.canChangeLane(vehicle, targetLane)) {
          vehicle.laneChangeIntent = {
            targetLane,
            reason: 'lane_closure',
            urgency: 1 - (distanceToClosure / 300),
            startTime: this.simulationTime
          };
          vehicle.isIndicating = targetLane < currentLane ? 'left' : 'right';
          return;
        }
      }
    }

    // Check if blocked by crashed/stopped vehicle - MUST try to go around
    // Always try RIGHT first (proper overtaking), only undertake as last resort
    // Stopped vehicles are more desperate and will continuously try to escape
    const isStopped = vehicle.currentSpeedMps < 2;

    if (vehicleAhead && (vehicleAhead.hasCrashed || vehicleAhead.currentSpeedMps < 1)) {
      const totalLength = this.world.road.lengthMeters;
      let rawDist = vehicleAhead.position - vehicle.position;
      if (rawDist < 0) {
        rawDist = totalLength + rawDist;
      }
      const gap = rawDist - vehicle.typeSpec.lengthMeters;

      // If we're getting close to the obstruction, need to change lane
      // Stopped vehicles should always try to escape regardless of gap
      if (gap < 100 || isStopped) {
        const rightLane = currentLane + 1;
        const leftLane = currentLane - 1;

        // First priority: overtake on the right (correct side in UK)
        // Also check that the escape lane doesn't have blockages ahead from where we'll end up
        if (rightLane < road.lanes.length && this.canChangeLane(vehicle, rightLane)) {
          const blockageAhead = this.hasBlockageInLane(vehicleAhead.position, rightLane, vehicle.id);

          if (!blockageAhead &&
              !(vehicle.typeSpec.isHGV && this.config.hgvLaneRestrictions &&
                rightLane === road.lanes.length - 1 && road.lanes.length >= 3)) {
            vehicle.laneChangeIntent = {
              targetLane: rightLane,
              reason: 'overtaking',
              urgency: isStopped ? 1.0 : Math.min(1, (100 - gap) / 50), // Max urgency when stopped
              startTime: this.simulationTime
            };
            vehicle.isIndicating = 'right';
            return;
          }
        }

        // Second priority: undertake on left ONLY if right is not possible
        // This is a last resort to avoid the collision
        if (leftLane >= 0 && this.canChangeLane(vehicle, leftLane)) {
          const blockageAhead = this.hasBlockageInLane(vehicleAhead.position, leftLane, vehicle.id);

          if (!blockageAhead) {
            vehicle.laneChangeIntent = {
              targetLane: leftLane,
              reason: 'overtaking',
              urgency: isStopped ? 1.0 : Math.min(1, (100 - gap) / 50),
              startTime: this.simulationTime
            };
            vehicle.isIndicating = 'left';
            return;
          }
        }
      }
    }

    // Check if blocked by slower (but moving) vehicle - apply driver personality frequency check
    if (vehicleAhead && !vehicleAhead.hasCrashed && vehicleAhead.currentSpeedMps >= 1 && Math.random() < laneChangeConsiderationChance) {
      // Calculate gap accounting for wrap-around
      const totalLength = this.world.road.lengthMeters;
      let rawDist = vehicleAhead.position - vehicle.position;
      if (rawDist < 0) {
        rawDist = totalLength + rawDist;
      }
      const gap = rawDist - vehicle.typeSpec.lengthMeters;
      const speedDiff = vehicle.targetSpeedMps - vehicleAhead.currentSpeedMps;

      if (gap < 50 && speedDiff > mphToMps(5)) {
        const rightLane = currentLane + 1;

        // Try to overtake on the right (proper overtaking in UK)
        // Must check both: can we change lane, AND is the lane clear ahead from where we'll end up
        if (rightLane < road.lanes.length && this.canChangeLane(vehicle, rightLane)) {
          // Also check for blockages from the position of the vehicle being overtaken
          // After overtaking, we'll be in front of them, so we need to see what's ahead from there
          const blockageFromOvertakePosition = this.hasBlockageInLane(vehicleAhead.position, rightLane, vehicle.id);

          if (!blockageFromOvertakePosition &&
              !(vehicle.typeSpec.isHGV && this.config.hgvLaneRestrictions &&
                rightLane === road.lanes.length - 1 && road.lanes.length >= 3)) {
            vehicle.laneChangeIntent = {
              targetLane: rightLane,
              reason: 'overtaking',
              urgency: speedDiff / mphToMps(20),
              startTime: this.simulationTime
            };
            vehicle.isIndicating = 'right';
            return;
          }
        }

        // Undertaking only allowed if setting enabled OR driver has low rule compliance
        if (this.config.allowUndertaking || Math.random() > vehicle.driver.ruleCompliance) {
          const leftLane = currentLane - 1;
          if (leftLane >= 0 && this.canChangeLane(vehicle, leftLane)) {
            // Also check from overtake position for undertaking
            const blockageFromOvertakePosition = this.hasBlockageInLane(vehicleAhead.position, leftLane, vehicle.id);

            if (!blockageFromOvertakePosition) {
              vehicle.laneChangeIntent = {
                targetLane: leftLane,
                reason: 'overtaking',
                urgency: speedDiff / mphToMps(20),
                startTime: this.simulationTime
              };
              vehicle.isIndicating = 'left';
              return;
            }
          }
        }
      }
    }

    // Slow-moving vehicles should actively seek slower lanes (left in UK)
    // This applies when vehicle is going significantly below the speed limit
    const speedLimitMps = mphToMps(this.config.speedLimitMph);
    const isMovingSlow = vehicle.currentSpeedMps < speedLimitMps * 0.7; // Below 70% of limit

    if (!isEmergencyVehicle && currentLane > 0 && isMovingSlow) {
      const leftLane = currentLane - 1;

      // Don't return to previous lane too quickly (unless urgent)
      const isReturningToPreviousLane = leftLane === vehicle.previousLaneIndex && timeSinceLastChange < minTimeSinceLastChange;

      // Slow vehicles should always try to move left - check more frequently
      if (!isReturningToPreviousLane && Math.random() < laneChangeConsiderationChance * 2) {
        if (this.canChangeLane(vehicle, leftLane)) {
          vehicle.laneChangeIntent = {
            targetLane: leftLane,
            reason: 'returning',
            urgency: 0.5, // Higher urgency for slow vehicles
            startTime: this.simulationTime
          };
          vehicle.isIndicating = 'left';
          return;
        }
      }
    }

    // Return to left lane - keep left rule (not for emergency vehicles - they stay right)
    if (!isEmergencyVehicle && currentLane > 0) {
      const leftLane = currentLane - 1;

      // Don't return to previous lane too quickly
      const isReturningToPreviousLane = leftLane === vehicle.previousLaneIndex && timeSinceLastChange < minTimeSinceLastChange;
      if (isReturningToPreviousLane) return; // Skip keep-left if we just came from there

      const vehicleAheadLeft = this.world.getVehicleAheadInLane(vehicle.position, leftLane, vehicle.id);
      const vehicleBehindLeft = this.world.getVehicleBehindInLane(vehicle.position, leftLane, vehicle.id);
      const vehicleBehindCurrent = this.world.getVehicleBehind(vehicle);
      const roadLen = this.world.road.lengthMeters;

      // Calculate gaps accounting for wrap-around
      let distAheadLeft = vehicleAheadLeft ? vehicleAheadLeft.position - vehicle.position : Infinity;
      if (distAheadLeft < 0) distAheadLeft = roadLen + distAheadLeft;

      let distBehindLeft = vehicleBehindLeft ? vehicle.position - vehicleBehindLeft.position : Infinity;
      if (distBehindLeft < 0) distBehindLeft = roadLen + distBehindLeft;

      let distBehindCurrent = vehicleBehindCurrent ? vehicle.position - vehicleBehindCurrent.position : Infinity;
      if (distBehindCurrent < 0) distBehindCurrent = roadLen + distBehindCurrent;

      // Check if left lane is completely empty (no vehicles within 200m either way)
      const leftLaneEmpty = distAheadLeft > 200 && distBehindLeft > 200;

      // Check if there's a faster vehicle behind that wants to overtake
      const vehicleBehindWantsToOvertake = vehicleBehindCurrent &&
        distBehindCurrent < 50 &&
        vehicleBehindCurrent.currentSpeedMps > vehicle.currentSpeedMps;

      const clearAhead = !vehicleAheadLeft || distAheadLeft > 60;
      const clearBehind = !vehicleBehindLeft || distBehindLeft > 40;

      // Different triggers for moving left:
      // 1. Left lane is empty - most drivers will eventually notice and move
      // 2. Vehicle behind wants to overtake - prompts move (if they notice)
      // 3. General keep-left rule (normal behavior)

      if (leftLaneEmpty && Math.random() < laneChangeConsiderationChance * 3) {
        // Empty left lane - higher chance to move (but not all drivers notice immediately)
        if (Math.random() < vehicle.driver.ruleCompliance * 0.8) {
          if (this.canChangeLane(vehicle, leftLane)) {
            vehicle.laneChangeIntent = {
              targetLane: leftLane,
              reason: 'returning',
              urgency: 0.4,
              startTime: this.simulationTime
            };
            vehicle.isIndicating = 'left';
            return;
          }
        }
      } else if (vehicleBehindWantsToOvertake && Math.random() < laneChangeConsiderationChance * 2) {
        // Someone behind wants to pass - move over if possible
        if (clearAhead && clearBehind && Math.random() < vehicle.driver.ruleCompliance * 0.6) {
          if (this.canChangeLane(vehicle, leftLane)) {
            vehicle.laneChangeIntent = {
              targetLane: leftLane,
              reason: 'returning',
              urgency: 0.5,
              startTime: this.simulationTime
            };
            vehicle.isIndicating = 'left';
            return;
          }
        }
      } else if (!vehicleAhead && Math.random() < laneChangeConsiderationChance) {
        // Normal keep-left when no one ahead
        if (clearAhead && clearBehind && Math.random() < vehicle.driver.ruleCompliance) {
          if (this.canChangeLane(vehicle, leftLane)) {
            vehicle.laneChangeIntent = {
              targetLane: leftLane,
              reason: 'returning',
              urgency: 0.2,
              startTime: this.simulationTime
            };
            vehicle.isIndicating = 'left';
          }
        }
      }
    }
  }

  private canChangeLane(vehicle: Vehicle, targetLane: number): boolean {
    if (vehicle.hasCrashed) return false;

    const road = this.world.road;

    if (targetLane < 0 || targetLane >= road.lanes.length) return false;
    if (road.lanes[targetLane].isClosed) return false;

    if (vehicle.typeSpec.isHGV && this.config.hgvLaneRestrictions) {
      if (!road.lanes[targetLane].isHGVAllowed) return false;
    }

    const vehicleAhead = this.world.getVehicleAheadInLane(vehicle.position, targetLane, vehicle.id);
    const vehicleBehind = this.world.getVehicleBehindInLane(vehicle.position, targetLane, vehicle.id);
    const roadLength = this.world.road.lengthMeters;
    const myHalfLength = vehicle.typeSpec.lengthMeters / 2;

    // Stopped or very slow vehicles can still change lanes with reduced gap requirements
    const isStopped = vehicle.currentSpeedMps < 2; // Below ~4.5 mph is considered stopped/crawling
    const effectiveSpeed = isStopped ? 5 : vehicle.currentSpeedMps; // Use minimum speed for gap calculations

    // Minimum gaps must account for full vehicle length plus safety buffer
    // For stopped vehicles, use much smaller gaps (they're just shuffling sideways)
    const minGapAhead = isStopped
      ? vehicle.typeSpec.lengthMeters + 3 // Just need clearance when stopped
      : effectiveSpeed * 1.5 * vehicle.driver.followingDistanceFactor + vehicle.typeSpec.lengthMeters + 5;
    const minGapBehind = isStopped
      ? vehicle.typeSpec.lengthMeters + 3 // Just need clearance when stopped
      : effectiveSpeed * 2.0 * vehicle.driver.followingDistanceFactor + vehicle.typeSpec.lengthMeters + 5;

    if (vehicleAhead) {
      // Calculate gap from FRONT of our vehicle to REAR of vehicle ahead
      let rawDistAhead = vehicleAhead.position - vehicle.position;
      if (rawDistAhead < 0) {
        rawDistAhead = roadLength + rawDistAhead;
      }
      // Gap = distance between centers - half of their length - half of our length
      const gapAhead = rawDistAhead - (vehicleAhead.typeSpec.lengthMeters / 2) - myHalfLength;

      // If vehicle ahead is crashed or stopped, require much larger gap (full stopping distance)
      if (vehicleAhead.hasCrashed || vehicleAhead.currentSpeedMps < 1) {
        const stoppingDistance = (vehicle.currentSpeedMps * vehicle.currentSpeedMps) / (2 * vehicle.typeSpec.decelerationMps2) + 20;
        if (gapAhead < stoppingDistance) return false;
      } else if (gapAhead < minGapAhead) {
        return false;
      }
    }

    if (vehicleBehind) {
      // Calculate gap from REAR of our vehicle to FRONT of vehicle behind
      let rawDistBehind = vehicle.position - vehicleBehind.position;
      if (rawDistBehind < 0) {
        rawDistBehind = roadLength + rawDistBehind;
      }
      // Gap = distance between centers - half of our length - half of their length
      const gapBehind = rawDistBehind - myHalfLength - (vehicleBehind.typeSpec.lengthMeters / 2);
      if (gapBehind < minGapBehind) return false;
    }

    // Check for blockages ahead in target lane - drivers can see far ahead on motorways
    const totalLength = this.world.road.lengthMeters;
    const vehiclesInTargetLane = this.world.getVehiclesInLane(targetLane);

    // Visibility distance for crashes - drivers can see stationary/crashed vehicles from very far away
    // On a straight motorway, visibility is often 500m+ in good conditions
    const crashVisibilityDistance = 500;

    // Lookahead distance for moving traffic: at least 150m, or 4 seconds of travel time
    const movingTrafficLookahead = Math.max(150, vehicle.currentSpeedMps * 4);

    for (const other of vehiclesInTargetLane) {
      if (other.id === vehicle.id) continue;

      let dist = other.position - vehicle.position;
      if (dist < 0) {
        dist = totalLength + dist; // wrap-around distance
      }

      // Skip vehicles behind us or very far away
      if (dist <= 0) continue;

      // CRASHED VEHICLES: Never change into a lane with a visible crash ahead
      // Drivers would clearly see a crash from far away and avoid that lane entirely
      if (other.hasCrashed) {
        if (dist < crashVisibilityDistance) {
          return false; // Don't change into a lane with a visible crash
        }
      }

      // STOPPED/STATIONARY VEHICLES: Also visible from far away
      // A queue of stopped traffic is clearly visible
      if (other.currentSpeedMps < 1 && !other.hasCrashed) {
        if (dist < crashVisibilityDistance) {
          return false; // Don't change into a lane with stopped traffic
        }
      }

      // SLOW-MOVING TRAFFIC: Check within normal lookahead distance
      if (dist < movingTrafficLookahead) {
        // Slow-moving vehicle (less than half our speed) - check if we have room to brake
        if (other.currentSpeedMps >= 1 && other.currentSpeedMps < vehicle.currentSpeedMps * 0.5) {
          // Calculate time to close the gap
          const closingSpeed = vehicle.currentSpeedMps - other.currentSpeedMps;
          if (closingSpeed > 0) {
            const timeToClose = dist / closingSpeed;
            // If we'd catch up in less than 3 seconds, don't change lane
            if (timeToClose < 3) return false;
          }
        }
        // Vehicle significantly slower than us - check we have adequate gap
        else if (other.currentSpeedMps >= 1 && other.currentSpeedMps < vehicle.currentSpeedMps - mphToMps(10)) {
          // Need at least 2 seconds of gap at closing speed
          const closingSpeed = vehicle.currentSpeedMps - other.currentSpeedMps;
          if (closingSpeed > 0) {
            const requiredGap = closingSpeed * 2 + vehicle.typeSpec.lengthMeters;
            if (dist < requiredGap) return false;
          }
        }
      }
    }

    return true;
  }

  /**
   * Check if there's a blockage (crash or stopped vehicle) in a lane ahead from a given position.
   * Used to check if overtaking would lead into a crash.
   */
  private hasBlockageInLane(fromPosition: number, laneIndex: number, excludeVehicleId: string): boolean {
    const totalLength = this.world.road.lengthMeters;
    const vehiclesInLane = this.world.getVehiclesInLane(laneIndex);

    // Visibility distance - how far ahead can the driver see crashes/stopped traffic
    const visibilityDistance = 500;

    for (const other of vehiclesInLane) {
      if (other.id === excludeVehicleId) continue;

      let dist = other.position - fromPosition;
      if (dist < 0) {
        dist = totalLength + dist; // wrap-around distance
      }

      // Only check vehicles ahead (positive distance)
      if (dist > 0 && dist < visibilityDistance) {
        // Crashed vehicle - definite blockage
        if (other.hasCrashed) {
          return true;
        }
        // Stopped/stationary vehicle - also a blockage
        if (other.currentSpeedMps < 1) {
          return true;
        }
      }
    }

    return false;
  }

  private updateVehiclePhysics(vehicle: Vehicle, dt: number): void {
    // Crashed vehicles just decelerate to stop
    if (vehicle.hasCrashed) {
      if (vehicle.currentSpeedMps > 0) {
        // Rapid deceleration from crash
        vehicle.currentSpeedMps = Math.max(0, vehicle.currentSpeedMps - vehicle.typeSpec.decelerationMps2 * 2 * dt);
      }
      return;
    }

    const vehicleAhead = this.world.getVehicleAhead(vehicle);
    const v = vehicle.currentSpeedMps;
    const v0 = vehicle.targetSpeedMps;
    const a = vehicle.typeSpec.accelerationMps2;
    const b = 2.0; // Comfortable deceleration

    // Calculate reaction time in seconds
    const reactionTimeSec = (vehicle.typeSpec.baseReactionTimeMs * vehicle.driver.reactionTimeMultiplier) / 1000;

    // Check if emergency braking is needed
    let needsEmergencyBraking = false;
    let acceleration = a * (1 - Math.pow(v / Math.max(v0, 0.1), 4));

    if (vehicleAhead) {
      // Gap to vehicle ahead (front to rear), accounting for wrap-around
      const totalLength = this.world.road.lengthMeters;
      let rawDist = vehicleAhead.position - vehicle.position;
      if (rawDist < 0) {
        rawDist = totalLength + rawDist; // wrap-around distance
      }
      const gap = rawDist -
                  (vehicle.typeSpec.lengthMeters / 2) -
                  (vehicleAhead.typeSpec.lengthMeters / 2);

      const deltaV = v - vehicleAhead.currentSpeedMps;

      // Calculate stopping distance at current speed
      const stoppingDistance = v * reactionTimeSec + (v * v) / (2 * vehicle.typeSpec.decelerationMps2);

      // If gap is less than stopping distance, we need to brake hard
      if (gap < stoppingDistance * 1.2) {
        needsEmergencyBraking = true;
        vehicle.isBraking = true;

        // Time since we "noticed" the danger (simulates reaction time)
        const timeSinceReaction = this.simulationTime - vehicle.lastReactionTime;

        if (timeSinceReaction >= reactionTimeSec) {
          // Driver has reacted - apply emergency braking
          acceleration = -vehicle.typeSpec.decelerationMps2;
        } else {
          // Still in reaction time - continue at current trajectory
          // This is where crashes can happen!
        }
      } else {
        // Normal IDM car-following
        const s0 = 2.0;
        const T = 1.5 * vehicle.driver.followingDistanceFactor;
        const sStar = s0 + Math.max(0, v * T + (v * deltaV) / (2 * Math.sqrt(a * b)));
        const interaction = Math.pow(sStar / Math.max(gap, 0.1), 2);
        acceleration = a * (1 - Math.pow(v / Math.max(v0, 0.1), 4) - interaction);
        vehicle.isBraking = acceleration < -0.5;
      }

      // Update reaction timer
      if (needsEmergencyBraking && vehicle.lastReactionTime === 0) {
        vehicle.lastReactionTime = this.simulationTime;
      } else if (!needsEmergencyBraking) {
        vehicle.lastReactionTime = 0;
        vehicle.isBraking = false;
      }
    } else {
      vehicle.isBraking = false;
      vehicle.lastReactionTime = 0;
    }

    // Clamp acceleration
    acceleration = clamp(acceleration, -vehicle.typeSpec.decelerationMps2, vehicle.typeSpec.accelerationMps2);

    // Update speed and position
    vehicle.currentSpeedMps = Math.max(0, v + acceleration * dt);
    vehicle.position += vehicle.currentSpeedMps * dt;
    vehicle.distanceTravelled += vehicle.currentSpeedMps * dt;
  }

  private detectAndHandleCollisions(): void {
    // Skip collision detection during cooldown period
    if (this.isInCooldown()) return;

    const vehicles = this.world.getAllVehicles();
    const totalLength = this.world.road.lengthMeters;

    for (const vehicle of vehicles) {
      if (vehicle.hasCrashed) continue;

      const vehicleAhead = this.world.getVehicleAhead(vehicle);
      if (!vehicleAhead) continue;

      // Calculate gap accounting for wrap-around
      let rawDist = vehicleAhead.position - vehicle.position;
      if (rawDist < 0) {
        rawDist = totalLength + rawDist; // wrap-around distance
      }

      // Gap from front of this vehicle to rear of vehicle ahead
      const gap = rawDist -
                  (vehicle.typeSpec.lengthMeters / 2) -
                  (vehicleAhead.typeSpec.lengthMeters / 2);

      // Check for collision (gap <= 0 means overlap)
      if (gap <= 0) {
        // COLLISION!
        vehicle.hasCrashed = true;
        vehicleAhead.hasCrashed = true;

        // Record collision for statistics and display
        const collisionPosition = (vehicle.position + vehicleAhead.position) / 2;
        this.world.recordCollision(collisionPosition, vehicle.laneIndex, this.simulationTime);

        // Cancel any lane changes
        vehicle.laneChangeIntent = null;
        vehicle.laneChangeProgress = 0;
        vehicle.isIndicating = null;
        vehicleAhead.laneChangeIntent = null;
        vehicleAhead.laneChangeProgress = 0;
        vehicleAhead.isIndicating = null;
      }
    }
  }

  private updateLaneChange(vehicle: Vehicle, dt: number): void {
    if (!vehicle.laneChangeIntent || vehicle.hasCrashed) return;

    // Lane change speed depends on vehicle speed - stopped vehicles change lanes more slowly
    const isStopped = vehicle.currentSpeedMps < 2;
    const baseLaneChangeSpeed = 0.8 * vehicle.driver.laneChangeAggressiveness;
    // Stopped vehicles take about 3x longer to shuffle into adjacent lane
    const laneChangeSpeed = isStopped ? baseLaneChangeSpeed * 0.3 : baseLaneChangeSpeed;
    vehicle.laneChangeProgress += dt * laneChangeSpeed;

    if (vehicle.laneChangeProgress >= 1.0) {
      // Record lane change history before completing
      vehicle.previousLaneIndex = vehicle.laneIndex;
      vehicle.lastLaneChangeTime = this.simulationTime;

      this.world.updateVehicleLane(vehicle, vehicle.laneChangeIntent.targetLane);
      vehicle.laneChangeIntent = null;
      vehicle.laneChangeProgress = 0;
      vehicle.isIndicating = null;
    }
  }

  private handleEmergencyResponses(): void {
    const emergencies = this.world.getEmergencyVehicles();
    const detectionRange = 200;

    for (const emergency of emergencies) {
      if (emergency.hasCrashed) continue;

      const allVehicles = this.world.getAllVehicles();

      for (const vehicle of allVehicles) {
        if (vehicle.id === emergency.id || vehicle.hasCrashed) continue;

        const distance = vehicle.position - emergency.position;

        if (distance > 0 && distance < detectionRange) {
          if (!vehicle.isYieldingToEmergency) {
            vehicle.isYieldingToEmergency = true;

            const targetLane = vehicle.laneIndex > 0 ? vehicle.laneIndex - 1 : vehicle.laneIndex + 1;
            if (targetLane >= 0 && targetLane < this.world.road.lanes.length && !vehicle.laneChangeIntent) {
              vehicle.laneChangeIntent = {
                targetLane,
                reason: 'emergency_yield',
                urgency: 1.0,
                startTime: this.simulationTime
              };
              vehicle.isIndicating = targetLane < vehicle.laneIndex ? 'left' : 'right';
            }
          }
        } else if (distance < -50) {
          vehicle.isYieldingToEmergency = false;
        }
      }
    }
  }

  public toggleLaneClosure(laneIndex: number): void {
    const lane = this.world.road.lanes[laneIndex];
    if (!lane) return;

    if (lane.isClosed) {
      openLane(this.world.road, laneIndex);
    } else {
      const roadLength = this.world.road.lengthMeters;
      closeLane(this.world.road, laneIndex, roadLength * 0.5, roadLength * 0.7);
    }
  }

  public isLaneClosed(laneIndex: number): boolean {
    return this.world.road.lanes[laneIndex]?.isClosed ?? false;
  }

  public get running(): boolean {
    return this.isRunning;
  }

  public getSimulationTime(): number {
    return this.simulationTime;
  }
}
