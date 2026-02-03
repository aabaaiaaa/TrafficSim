# Claude Project Guide

Quick reference for understanding and modifying this traffic simulation.

## Architecture Overview

```
User Input → SimulationEngine.update() → Physics/Decisions → World State → Renderer → Canvas
```

**Main loop** (`src/main.ts`):
- `requestAnimationFrame` calls `engine.update(deltaTime)` then `renderer.render(world)`

## Key Files

| File | Purpose |
|------|---------|
| `src/engine/SimulationEngine.ts` | **Core logic** - spawning, physics, collisions, lane changes |
| `src/engine/SimulationWorld.ts` | **State container** - vehicles map, lane indexing, queries |
| `src/models/Vehicle.ts` | Vehicle creation, `getValidVehicleCategory()` for spawn restrictions |
| `src/models/Driver.ts` | `createDriver()` with probabilistic personality assignment |
| `src/rendering/Renderer.ts` | Canvas drawing, vehicle colors, indicators |
| `src/types.ts` | All TypeScript interfaces |
| `src/config/VehicleSpecs.ts` | Vehicle type definitions (speed, length, etc.) |

## Core Data Structures

### Vehicle (src/types.ts)
```typescript
interface Vehicle {
  id: string;
  typeSpec: VehicleTypeSpec;  // From VEHICLE_SPECS
  driver: DriverProfile;       // Generated personality
  laneIndex: number;           // 0 = leftmost (slow lane UK)
  position: number;            // Meters from road start
  currentSpeedMps: number;     // Actual speed
  targetSpeedMps: number;      // Desired speed
  laneChangeIntent: LaneChangeIntent | null;
  laneChangeProgress: number;  // 0-1 during lane change
  hasCrashed: boolean;
  isBraking: boolean;
  lastReactionTime: number;    // For collision reaction delay
}
```

### SimulationWorld Queries
```typescript
world.getVehicleAhead(vehicle)           // Same lane, ahead
world.getVehicleBehind(vehicle)          // Same lane, behind
world.getVehicleAheadInLane(pos, lane)   // Specific lane lookup
world.getVehiclesInLane(laneIndex)       // All in lane
world.getAllVehicles()                   // All vehicles
world.getEmergencyVehicles()             // Active emergencies
```

## Coordinate System

- **X-axis**: Position along road (meters from start, increases left-to-right on screen)
- **Y-axis**: Across road (lane position)
- **Lane 0**: Leftmost lane (slow lane in UK)
- **Higher lane index**: Further right (overtaking lanes)
- Vehicles travel left-to-right visually

## Physics Model

Uses **Intelligent Driver Model (IDM)** in `updateVehiclePhysics()`:

```typescript
// Free acceleration (no vehicle ahead)
acceleration = a * (1 - (v/v0)^4)

// With vehicle ahead - adds interaction term
sStar = s0 + v*T + (v*deltaV)/(2*sqrt(a*b))
acceleration = a * (1 - (v/v0)^4 - (sStar/gap)^2)
```

Where:
- `v` = current speed, `v0` = desired speed
- `a` = max acceleration, `b` = comfortable deceleration
- `s0` = minimum gap (2m), `T` = time headway (1.5s * followingDistanceFactor)
- `gap` = distance to vehicle ahead

## Collision System

1. **Detection** (`detectAndHandleCollisions`): Compare front of vehicle to rear of vehicle ahead
2. **Reaction Time**: When danger detected, `lastReactionTime` is set. Braking only starts after `reactionTimeSec` passes
3. **Crash**: Sets `hasCrashed = true` on both vehicles, cancels lane changes
4. **Post-crash**: Crashed vehicles decelerate at 2x normal rate until stopped

## Lane Change Logic

Decision flow in `evaluateLaneChange()`:
1. Check lane closure → must merge
2. Check if blocked by slower vehicle → want to overtake
3. Check if can return to left lane → keep-left rule

Execution in `canChangeLane()`:
- Verify lane exists and not closed
- Check HGV restrictions
- Calculate safe gaps ahead/behind in target lane

## UK Rules Implementation

| Rule | Implementation |
|------|----------------|
| Drive left | Lane 0 is slow lane, vehicles return left when clear |
| Overtake right | `evaluateLaneChange` tries right lane first |
| No undertaking | Left lane only tried if `allowUndertaking` or low compliance |
| HGV restriction | `getValidVehicleCategory()` filters at spawn, `canChangeLane()` blocks |

## Spawning

In `spawnVehicles()`:
1. Fixed spawn position (30m from start)
2. Check 50m safe zone around spawn point
3. `getValidVehicleCategory()` respects lane restrictions
4. Initial speed: 70-100% of target (simulates joining traffic)

## Adding New Features

### New Vehicle Type
1. Add to `VehicleCategory` enum in `types.ts`
2. Add spec to `VEHICLE_SPECS` in `config/VehicleSpecs.ts`
3. Add spawn weight to `VEHICLE_SPAWN_WEIGHTS`
4. Renderer auto-uses `typeSpec.color`

### New Driver Behavior
1. Add property to `DriverProfile` in `types.ts`
2. Calculate in `createDriver()` in `models/Driver.ts`
3. Use in `SimulationEngine` decision/physics methods

### New Rule Toggle
1. Add to `SimulationConfig` in `types.ts`
2. Add default in `config/SimulationConfig.ts`
3. Add UI control in `index.html`
4. Wire up in `main.ts` setupUI
5. Check in relevant engine method

## Common Modifications

**Change spawn rate**: `config.vehicleSpawnRate` (vehicles/min)

**Change safe following distance**: Modify `T` (time headway) in `updateVehiclePhysics`

**Change lane change speed**: Modify `laneChangeSpeed` in `updateLaneChange`

**Change reaction times**: Modify `baseReactionTimeMs` in vehicle specs

**Add new statistic**:
1. Track in `SimulationWorld`
2. Add to `SimulationStats` interface
3. Display in `main.ts` updateStats

## Performance Notes

- Vehicles stored in `Map<string, Vehicle>` for O(1) lookup
- Lane index maintained separately for fast lane queries
- No spatial partitioning yet - queries are O(n) per lane
- Canvas rendering is simple rectangles, no sprites

## Testing Scenarios

To test collision system: Set high density, spawn emergency vehicle (causes sudden braking)

To test lane changes: Close a lane, watch merge behavior

To test HGV rules: Check outer lane never has lorries when 3+ lanes
