import { Road, Lane, SlipRoad, Junction, SimulationConfig } from '../types';
import { kmToMeters } from '../utils/math';

const LANE_WIDTH_METERS = 3.65; // UK standard lane width

function createJunctions(roadLength: number, count: number, baseExitProbability: number, baseSpawnRate: number): Junction[] {
  const junctions: Junction[] = [];

  // Estimate row length based on typical canvas width (~1600px - margins) / 8 pixels per meter
  // This gives us approximately 187m per row
  const estimatedRowLength = 187;
  const totalRows = Math.ceil(roadLength / estimatedRowLength);

  // Place junctions in the middle of evenly-distributed rows
  // Skip the first and last rows to avoid edge issues
  const usableRows = Math.max(count, totalRows - 2);
  const rowStep = Math.floor(usableRows / count);

  for (let i = 0; i < count; i++) {
    // Calculate which row this junction should be on (starting from row 1, not row 0)
    const targetRow = 1 + i * rowStep;

    // Place junction at the center of that row (50% of the way through)
    // This ensures it's well away from the edges/transitions
    const basePosition = (targetRow + 0.5) * estimatedRowLength;

    // Clamp to valid road range
    const clampedPosition = Math.min(Math.max(basePosition, 400), roadLength - 400);

    junctions.push({
      id: `junction_${i + 1}`,
      positionOnRoad: clampedPosition,
      offSlip: {
        id: `offslip_${i + 1}`,
        type: 'exit',
        startPosition: clampedPosition - 100, // Off-slip starts 100m before junction center
        length: 80,
        exitProbability: baseExitProbability
      },
      onSlip: {
        id: `onslip_${i + 1}`,
        type: 'entry',
        startPosition: clampedPosition + 20, // On-slip starts just after off-slip ends
        length: 80,
        spawnRate: baseSpawnRate
      }
    });
  }

  return junctions;
}

export function createRoad(config: SimulationConfig): Road {
  const lengthMeters = kmToMeters(config.roadLengthKm);
  const lanes: Lane[] = [];

  for (let i = 0; i < config.laneCount; i++) {
    const isOuterLane = i === config.laneCount - 1 && config.laneCount >= 3;
    lanes.push({
      index: i,
      widthMeters: LANE_WIDTH_METERS,
      isHGVAllowed: !isOuterLane || !config.hgvLaneRestrictions,
      isClosed: false,
      closureStartPosition: null,
      closureEndPosition: null
    });
  }

  // Create functional junctions with off-slip and on-slip pairs
  const junctions = createJunctions(
    lengthMeters,
    config.junctionCount ?? 4,
    config.baseExitProbability ?? 0.15,
    config.baseOnSlipSpawnRate ?? 30
  );

  // Create legacy slip roads from junctions for backward compatibility
  const slipRoads: SlipRoad[] = junctions.flatMap(j => [
    {
      id: j.offSlip.id,
      type: 'exit' as const,
      position: j.offSlip.startPosition,
      length: j.offSlip.length,
      targetLaneIndex: 0
    },
    {
      id: j.onSlip.id,
      type: 'entry' as const,
      position: j.onSlip.startPosition,
      length: j.onSlip.length,
      targetLaneIndex: 0
    }
  ]);

  return {
    id: 'main_road',
    lanes,
    speedLimitMph: config.speedLimitMph,
    lengthMeters,
    slipRoads,
    junctions
  };
}

export function getLaneYPosition(laneIndex: number, laneCount: number, roadCenterY: number): number {
  // UK: Lane 0 is leftmost (slow lane)
  // Calculate offset from center
  const totalWidth = laneCount * LANE_WIDTH_METERS;
  const leftEdge = roadCenterY - totalWidth / 2;
  return leftEdge + (laneIndex + 0.5) * LANE_WIDTH_METERS;
}

export function getRoadTotalWidth(laneCount: number): number {
  return laneCount * LANE_WIDTH_METERS;
}

export function closeLane(road: Road, laneIndex: number, startPosition: number, endPosition: number): void {
  const lane = road.lanes[laneIndex];
  if (lane) {
    lane.isClosed = true;
    lane.closureStartPosition = startPosition;
    lane.closureEndPosition = endPosition;
  }
}

export function openLane(road: Road, laneIndex: number): void {
  const lane = road.lanes[laneIndex];
  if (lane) {
    lane.isClosed = false;
    lane.closureStartPosition = null;
    lane.closureEndPosition = null;
  }
}
