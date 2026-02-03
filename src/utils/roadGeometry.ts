// Road geometry utilities for multi-row layout

import { RoadRowConfig } from '../types';

export interface RowPosition {
  rowIndex: number;         // Which row (0 = top)
  positionInRow: number;    // Position within that row (meters from left edge)
}

/**
 * Convert a 1D road position to row index and position within row.
 * The road snakes left-to-right across multiple rows.
 */
export function positionToRow(
  position: number,
  rowLength: number,
  totalRows: number
): RowPosition {
  const totalLength = rowLength * totalRows;
  // Wrap position for looping road
  const wrappedPosition = ((position % totalLength) + totalLength) % totalLength;

  const rowIndex = Math.floor(wrappedPosition / rowLength);
  const positionInRow = wrappedPosition % rowLength;

  return {
    rowIndex,
    positionInRow
  };
}

/**
 * Convert row position to screen coordinates.
 */
export function rowToScreenPosition(
  rowPosition: RowPosition,
  rowSpacing: number,
  baseY: number,
  metersToPixels: number
): { x: number; y: number } {
  return {
    x: rowPosition.positionInRow * metersToPixels,
    y: baseY + rowPosition.rowIndex * rowSpacing
  };
}

/**
 * Calculate row configuration based on total road length and available screen width.
 */
export function calculateRowConfig(
  totalLengthMeters: number,
  canvasWidth: number,
  metersToPixels: number,
  marginPixels: number = 50
): RoadRowConfig {
  // Available width for road in meters
  const availableWidthPixels = canvasWidth - 2 * marginPixels;
  const rowLength = availableWidthPixels / metersToPixels;
  const rowCount = Math.ceil(totalLengthMeters / rowLength);

  return {
    rowLength,
    rowCount,
    rowSpacing: 180, // pixels between row centers - enough space for slip roads
    totalLength: totalLengthMeters
  };
}

/**
 * Check if a position is near a row transition point.
 */
export function isNearRowTransition(
  position: number,
  rowLength: number,
  threshold: number = 50
): boolean {
  const posInRow = position % rowLength;
  return posInRow < threshold || posInRow > rowLength - threshold;
}

/**
 * Get the absolute position from row index and position in row.
 */
export function rowToAbsolutePosition(
  rowIndex: number,
  positionInRow: number,
  rowLength: number
): number {
  return rowIndex * rowLength + positionInRow;
}
