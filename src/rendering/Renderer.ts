import { SimulationWorld, CollisionRecord } from '../engine/SimulationWorld';
import { Camera } from './Camera';
import { Vehicle, VehicleCategory, RoadRowConfig, Junction } from '../types';
import { getRoadTotalWidth } from '../models/Road';
import { mpsToMph } from '../utils/math';
import { positionToRow } from '../utils/roadGeometry';

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public camera: Camera;

  // Colors
  private readonly grassColor = '#2d5a27';
  private readonly roadColor = '#3a3a3a';
  private readonly lineColor = '#ffffff';
  private readonly closedLaneColor = 'rgba(255, 100, 100, 0.3)';

  // Flashing state for emergency lights
  private flashState: boolean = false;
  private lastFlashTime: number = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.camera = new Camera(canvas);

    // Initial resize
    this.resize();

    // Handle window resize
    window.addEventListener('resize', () => this.resize());
  }

  public resize(): void {
    const container = this.canvas.parentElement;
    if (container) {
      this.canvas.width = container.clientWidth;
      this.canvas.height = container.clientHeight;
      this.camera.resize(this.canvas.width, this.canvas.height);
    }
  }

  public render(world: SimulationWorld, cooldownRemaining: number = 0, simulationTime: number = 0): void {
    const ctx = this.ctx;
    const now = performance.now();

    // Update row config if canvas size changed
    world.updateRowConfig(this.canvas.width);

    // Update flash state for emergency lights
    if (now - this.lastFlashTime > 150) {
      this.flashState = !this.flashState;
      this.lastFlashTime = now;
    }

    // Clear canvas
    ctx.fillStyle = this.grassColor;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Apply camera transform (simplified for multi-row - just zoom and vertical pan)
    ctx.save();
    ctx.translate(0, -this.camera.y * this.camera.zoom);
    ctx.scale(this.camera.zoom, this.camera.zoom);

    // Render road rows
    this.renderRoad(ctx, world);

    // Render vehicles
    this.renderVehicles(ctx, world);

    // Render collision marker
    const lastCollision = world.getLastCollision();
    if (lastCollision) {
      this.renderCollisionMarker(ctx, world, lastCollision, simulationTime);
    }

    ctx.restore();

    // Render collision count overlay
    this.renderCollisionCount(ctx, world.getCollisionCount());

    // Render cooldown overlay if active
    if (cooldownRemaining > 0) {
      this.renderCooldownOverlay(ctx, cooldownRemaining);
    }
  }

  private renderCollisionMarker(ctx: CanvasRenderingContext2D, world: SimulationWorld, collision: CollisionRecord, simulationTime: number): void {
    const timeSinceCollision = simulationTime - collision.time;
    const markerDuration = 10; // Show marker for 10 seconds

    if (timeSinceCollision > markerDuration) return;

    const rowConfig = world.rowConfig;
    const road = world.road;
    const roadWidth = getRoadTotalWidth(road.lanes.length) * this.camera.metersToPixels;
    const laneWidth = roadWidth / road.lanes.length;
    const marginX = 50;
    const baseY = 80;

    // Get position in row
    const rowPos = positionToRow(collision.position, rowConfig.rowLength, rowConfig.rowCount);
    const rowY = baseY + rowPos.rowIndex * rowConfig.rowSpacing;
    const x = marginX + rowPos.positionInRow * this.camera.metersToPixels;
    const y = rowY - roadWidth / 2 + (collision.laneIndex + 0.5) * laneWidth;

    // Fade out over time
    const alpha = Math.max(0, 1 - timeSinceCollision / markerDuration);

    // Pulsing effect
    const pulse = 1 + Math.sin(timeSinceCollision * 5) * 0.2;
    const radius = 25 * pulse;

    // Draw collision marker (red circle with X)
    ctx.save();
    ctx.globalAlpha = alpha;

    // Outer glow
    ctx.fillStyle = 'rgba(255, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.arc(x, y, radius + 10, 0, Math.PI * 2);
    ctx.fill();

    // Inner circle
    ctx.fillStyle = '#ff0000';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    // X symbol
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 10, y - 10);
    ctx.lineTo(x + 10, y + 10);
    ctx.moveTo(x + 10, y - 10);
    ctx.lineTo(x - 10, y + 10);
    ctx.stroke();

    // "CRASH" text above
    ctx.fillStyle = '#ff0000';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('CRASH', x, y - radius - 15);

    ctx.restore();
  }

  private renderCollisionCount(ctx: CanvasRenderingContext2D, count: number): void {
    const x = this.canvas.width - 120;
    const y = 30;

    // Background box
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.beginPath();
    ctx.roundRect(x - 10, y - 20, 120, 35, 5);
    ctx.fill();

    // Border
    ctx.strokeStyle = count > 0 ? '#ff4444' : '#666666';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Text
    ctx.fillStyle = count > 0 ? '#ff4444' : '#ffffff';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'left';
    ctx.fillText(`Collisions: ${count}`, x, y);
  }

  private renderCooldownOverlay(ctx: CanvasRenderingContext2D, secondsRemaining: number): void {
    const width = this.canvas.width;
    const height = this.canvas.height;

    // Semi-transparent overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(0, 0, width, height);

    // Message box
    const boxWidth = 300;
    const boxHeight = 80;
    const boxX = (width - boxWidth) / 2;
    const boxY = 40;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.strokeStyle = '#ffaa00';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 8);
    ctx.fill();
    ctx.stroke();

    // Text
    ctx.fillStyle = '#ffaa00';
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('SETTLING TRAFFIC', width / 2, boxY + 30);

    ctx.fillStyle = '#ffffff';
    ctx.font = '14px Arial';
    ctx.fillText(`Collisions disabled for ${secondsRemaining.toFixed(1)}s`, width / 2, boxY + 55);

    ctx.textAlign = 'left';
  }

  private renderRoad(ctx: CanvasRenderingContext2D, world: SimulationWorld): void {
    const road = world.road;
    const rowConfig = world.rowConfig;
    const roadWidth = getRoadTotalWidth(road.lanes.length) * this.camera.metersToPixels;
    const laneWidth = roadWidth / road.lanes.length;
    const marginX = 50;
    const baseY = 80;

    // Render each road row
    for (let rowIndex = 0; rowIndex < rowConfig.rowCount; rowIndex++) {
      const rowY = baseY + rowIndex * rowConfig.rowSpacing;
      const rowLengthPixels = rowConfig.rowLength * this.camera.metersToPixels;

      // Road surface
      ctx.fillStyle = this.roadColor;
      ctx.fillRect(marginX, rowY - roadWidth / 2, rowLengthPixels, roadWidth);

      // Lane markings (dashed)
      ctx.strokeStyle = this.lineColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([20, 15]);

      for (let i = 1; i < road.lanes.length; i++) {
        const y = rowY - roadWidth / 2 + i * laneWidth;
        ctx.beginPath();
        ctx.moveTo(marginX, y);
        ctx.lineTo(marginX + rowLengthPixels, y);
        ctx.stroke();
      }

      // Edge lines (solid)
      ctx.setLineDash([]);
      ctx.lineWidth = 3;

      // Top edge
      ctx.beginPath();
      ctx.moveTo(marginX, rowY - roadWidth / 2);
      ctx.lineTo(marginX + rowLengthPixels, rowY - roadWidth / 2);
      ctx.stroke();

      // Bottom edge
      ctx.beginPath();
      ctx.moveTo(marginX, rowY + roadWidth / 2);
      ctx.lineTo(marginX + rowLengthPixels, rowY + roadWidth / 2);
      ctx.stroke();

      // Row number label
      ctx.fillStyle = '#ffffff';
      ctx.font = '12px Arial';
      ctx.fillText(`Row ${rowIndex + 1}`, marginX + 5, rowY - roadWidth / 2 - 5);

      // Draw direction arrows
      this.renderDirectionArrows(ctx, marginX, rowY, rowLengthPixels, roadWidth);
    }

    // Draw row connections (curves at ends)
    this.renderRowConnections(ctx, rowConfig, roadWidth, marginX, baseY);

    // Render junctions on their respective rows
    this.renderJunctions(ctx, world, rowConfig, roadWidth, marginX, baseY);

    // Render lane closures on appropriate rows
    this.renderLaneClosures(ctx, world, rowConfig, roadWidth, laneWidth, marginX, baseY);
  }

  private renderDirectionArrows(ctx: CanvasRenderingContext2D, marginX: number, rowY: number, rowLength: number, _roadWidth: number): void {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    const arrowSpacing = 200;

    for (let x = marginX + 100; x < marginX + rowLength - 50; x += arrowSpacing) {
      ctx.beginPath();
      ctx.moveTo(x, rowY - 5);
      ctx.lineTo(x + 20, rowY);
      ctx.lineTo(x, rowY + 5);
      ctx.closePath();
      ctx.fill();
    }
  }

  private renderRowConnections(ctx: CanvasRenderingContext2D, rowConfig: RoadRowConfig, roadWidth: number, marginX: number, baseY: number): void {
    const rowLengthPixels = rowConfig.rowLength * this.camera.metersToPixels;

    for (let i = 0; i < rowConfig.rowCount - 1; i++) {
      const fromY = baseY + i * rowConfig.rowSpacing;
      const toY = baseY + (i + 1) * rowConfig.rowSpacing;

      // Connection on the right side
      const rightX = marginX + rowLengthPixels;

      ctx.fillStyle = this.roadColor;

      // Draw a curved connection
      ctx.beginPath();
      ctx.moveTo(rightX, fromY - roadWidth / 2);
      ctx.quadraticCurveTo(rightX + 40, fromY, rightX + 40, (fromY + toY) / 2);
      ctx.quadraticCurveTo(rightX + 40, toY, rightX, toY - roadWidth / 2);
      ctx.lineTo(rightX, toY + roadWidth / 2);
      ctx.quadraticCurveTo(rightX + 40 + roadWidth, toY, rightX + 40 + roadWidth, (fromY + toY) / 2);
      ctx.quadraticCurveTo(rightX + 40 + roadWidth, fromY, rightX, fromY + roadWidth / 2);
      ctx.closePath();
      ctx.fill();

      // Draw edge lines for the connection
      ctx.strokeStyle = this.lineColor;
      ctx.lineWidth = 3;
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(rightX, fromY - roadWidth / 2);
      ctx.quadraticCurveTo(rightX + 40, fromY, rightX + 40, (fromY + toY) / 2);
      ctx.quadraticCurveTo(rightX + 40, toY, rightX, toY - roadWidth / 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(rightX, fromY + roadWidth / 2);
      ctx.quadraticCurveTo(rightX + 40 + roadWidth, fromY, rightX + 40 + roadWidth, (fromY + toY) / 2);
      ctx.quadraticCurveTo(rightX + 40 + roadWidth, toY, rightX, toY + roadWidth / 2);
      ctx.stroke();
    }
  }

  private renderJunctions(ctx: CanvasRenderingContext2D, world: SimulationWorld, rowConfig: RoadRowConfig, roadWidth: number, marginX: number, baseY: number): void {
    for (const junction of world.road.junctions) {
      this.renderJunction(ctx, junction, rowConfig, roadWidth, marginX, baseY);
    }
  }

  private renderJunction(ctx: CanvasRenderingContext2D, junction: Junction, rowConfig: RoadRowConfig, roadWidth: number, marginX: number, baseY: number): void {
    const offSlipPos = positionToRow(junction.offSlip.startPosition, rowConfig.rowLength, rowConfig.rowCount);
    const onSlipPos = positionToRow(junction.onSlip.startPosition, rowConfig.rowLength, rowConfig.rowCount);
    const slipRoadWidth = 25; // Width of slip road
    const slipHeight = 80; // How far slip roads extend above the main road

    // Render off-slip (exit) - vehicles go UP and RIGHT to exit (direction of travel)
    const offX = marginX + offSlipPos.positionInRow * this.camera.metersToPixels;
    const offRowY = baseY + offSlipPos.rowIndex * rowConfig.rowSpacing;
    const offLength = junction.offSlip.length * this.camera.metersToPixels;
    const mainRoadTop = offRowY - roadWidth / 2;

    // Off-slip road surface - diagonal road going up and to the right
    ctx.fillStyle = this.roadColor;
    ctx.beginPath();
    ctx.moveTo(offX, mainRoadTop); // Start at main road
    ctx.lineTo(offX + slipRoadWidth, mainRoadTop);
    ctx.lineTo(offX + offLength * 0.5 + slipRoadWidth, mainRoadTop - slipHeight); // End point top-right
    ctx.lineTo(offX + offLength * 0.5, mainRoadTop - slipHeight);
    ctx.closePath();
    ctx.fill();

    // Off-slip edge lines
    ctx.strokeStyle = this.lineColor;
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(offX, mainRoadTop);
    ctx.lineTo(offX + offLength * 0.5, mainRoadTop - slipHeight);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(offX + slipRoadWidth, mainRoadTop);
    ctx.lineTo(offX + offLength * 0.5 + slipRoadWidth, mainRoadTop - slipHeight);
    ctx.stroke();

    // Exit sign/arrow (red) - pointing up-right
    ctx.fillStyle = '#cc4444';
    const exitArrowX = offX + offLength * 0.25;
    const exitArrowY = mainRoadTop - slipHeight * 0.5;
    ctx.beginPath();
    ctx.moveTo(exitArrowX, exitArrowY + 8);
    ctx.lineTo(exitArrowX + 12, exitArrowY - 4);
    ctx.lineTo(exitArrowX - 4, exitArrowY - 4);
    ctx.closePath();
    ctx.fill();

    // Render on-slip (entry) - vehicles come DOWN this road to enter
    const onX = marginX + onSlipPos.positionInRow * this.camera.metersToPixels;
    const onRowY = baseY + onSlipPos.rowIndex * rowConfig.rowSpacing;
    const onLength = junction.onSlip.length * this.camera.metersToPixels;
    const onMainRoadTop = onRowY - roadWidth / 2;

    // On-slip road surface - diagonal road coming down from top-left
    ctx.fillStyle = this.roadColor;
    ctx.beginPath();
    ctx.moveTo(onX - onLength * 0.3, onMainRoadTop - slipHeight); // Start from top
    ctx.lineTo(onX - onLength * 0.3 + slipRoadWidth, onMainRoadTop - slipHeight);
    ctx.lineTo(onX + onLength * 0.5 + slipRoadWidth, onMainRoadTop); // Merge point
    ctx.lineTo(onX + onLength * 0.5, onMainRoadTop);
    ctx.closePath();
    ctx.fill();

    // On-slip edge lines
    ctx.strokeStyle = this.lineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(onX - onLength * 0.3, onMainRoadTop - slipHeight);
    ctx.lineTo(onX + onLength * 0.5, onMainRoadTop);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(onX - onLength * 0.3 + slipRoadWidth, onMainRoadTop - slipHeight);
    ctx.lineTo(onX + onLength * 0.5 + slipRoadWidth, onMainRoadTop);
    ctx.stroke();

    // Entry sign/arrow (green)
    ctx.fillStyle = '#44cc44';
    const entryArrowX = onX + onLength * 0.1;
    const entryArrowY = onMainRoadTop - slipHeight * 0.5;
    ctx.beginPath();
    ctx.moveTo(entryArrowX, entryArrowY + 8);
    ctx.lineTo(entryArrowX + 12, entryArrowY);
    ctx.lineTo(entryArrowX, entryArrowY - 8);
    ctx.closePath();
    ctx.fill();

    // Junction label
    ctx.fillStyle = '#ffffff';
    ctx.font = '11px Arial';
    ctx.fillText(junction.id, offX - 20, mainRoadTop - slipHeight - 8);
  }

  private renderLaneClosures(ctx: CanvasRenderingContext2D, world: SimulationWorld, rowConfig: RoadRowConfig, roadWidth: number, laneWidth: number, marginX: number, baseY: number): void {
    for (const lane of world.road.lanes) {
      if (lane.isClosed && lane.closureStartPosition !== null && lane.closureEndPosition !== null) {
        // Find which rows the closure spans
        const startPos = positionToRow(lane.closureStartPosition, rowConfig.rowLength, rowConfig.rowCount);
        const endPos = positionToRow(lane.closureEndPosition, rowConfig.rowLength, rowConfig.rowCount);

        for (let rowIndex = startPos.rowIndex; rowIndex <= endPos.rowIndex; rowIndex++) {
          const rowY = baseY + rowIndex * rowConfig.rowSpacing;
          const laneY = rowY - roadWidth / 2 + lane.index * laneWidth;

          const startX = rowIndex === startPos.rowIndex
            ? marginX + startPos.positionInRow * this.camera.metersToPixels
            : marginX;
          const endX = rowIndex === endPos.rowIndex
            ? marginX + endPos.positionInRow * this.camera.metersToPixels
            : marginX + rowConfig.rowLength * this.camera.metersToPixels;

          ctx.fillStyle = this.closedLaneColor;
          ctx.fillRect(startX, laneY, endX - startX, laneWidth);

          // Warning cones
          ctx.fillStyle = '#ff6600';
          for (let x = startX; x <= endX; x += 30 * this.camera.metersToPixels) {
            ctx.beginPath();
            ctx.arc(x, laneY + laneWidth / 2, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }

  private renderVehicles(ctx: CanvasRenderingContext2D, world: SimulationWorld): void {
    const road = world.road;
    const rowConfig = world.rowConfig;
    const roadWidth = getRoadTotalWidth(road.lanes.length) * this.camera.metersToPixels;
    const marginX = 50;
    const baseY = 80;

    for (const vehicle of world.getAllVehicles()) {
      this.renderVehicle(ctx, vehicle, world, rowConfig, roadWidth, marginX, baseY);
    }
  }

  private renderVehicle(ctx: CanvasRenderingContext2D, vehicle: Vehicle, world: SimulationWorld, rowConfig: RoadRowConfig, roadWidth: number, marginX: number, baseY: number): void {
    const road = world.road;
    const slipHeight = 80; // Must match junction rendering

    // Get row position from 1D position
    const rowPos = positionToRow(vehicle.position, rowConfig.rowLength, rowConfig.rowCount);
    const rowY = baseY + rowPos.rowIndex * rowConfig.rowSpacing;

    // Calculate lane Y offset within the row
    const laneCount = road.lanes.length;
    const laneWidth = roadWidth / laneCount;
    let laneYOffset = -roadWidth / 2 + (vehicle.laneIndex + 0.5) * laneWidth;

    // Handle lane change interpolation
    if (vehicle.laneChangeIntent && vehicle.laneChangeProgress > 0) {
      const targetLaneOffset = -roadWidth / 2 + (vehicle.laneChangeIntent.targetLane + 0.5) * laneWidth;
      laneYOffset = laneYOffset + (targetLaneOffset - laneYOffset) * vehicle.laneChangeProgress;
    }

    let x = marginX + rowPos.positionInRow * this.camera.metersToPixels;
    let y = rowY + laneYOffset;
    let rotation = 0;

    // Check if vehicle is on an on-slip (just entered)
    if (vehicle.enteredViaSlipId && vehicle.laneIndex === 0) {
      const junction = road.junctions.find(j => j.onSlip.id === vehicle.enteredViaSlipId);
      if (junction) {
        const onSlip = junction.onSlip;
        const distanceFromSlipStart = vehicle.position - onSlip.startPosition;
        const slipLength = onSlip.length;

        // Vehicle is still on the slip road (first 70% of slip length)
        if (distanceFromSlipStart >= 0 && distanceFromSlipStart < slipLength * 0.7) {
          const progress = distanceFromSlipStart / (slipLength * 0.7); // 0 = top of slip, 1 = merged
          const onSlipPos = positionToRow(onSlip.startPosition, rowConfig.rowLength, rowConfig.rowCount);
          const onX = marginX + onSlipPos.positionInRow * this.camera.metersToPixels;
          const onRowY = baseY + onSlipPos.rowIndex * rowConfig.rowSpacing;
          const mainRoadTop = onRowY - roadWidth / 2;
          const onLength = slipLength * this.camera.metersToPixels;

          // Interpolate position along the slip road
          const startX = onX - onLength * 0.3 + 12;
          const startY = mainRoadTop - slipHeight + 10;
          const endX = onX + onLength * 0.5 + 12;
          const endY = mainRoadTop + laneWidth / 2;

          x = startX + (endX - startX) * progress;
          y = startY + (endY - startY) * progress;
          rotation = Math.atan2(endY - startY, endX - startX);
        }
      }
    }

    // Check if vehicle is on an off-slip (exiting)
    if (vehicle.isExiting && vehicle.exitTargetSlipId && vehicle.laneIndex === 0) {
      const junction = road.junctions.find(j => j.offSlip.id === vehicle.exitTargetSlipId);
      if (junction) {
        const offSlip = junction.offSlip;
        const distanceFromSlipStart = vehicle.position - offSlip.startPosition;
        const slipLength = offSlip.length;

        // Vehicle is on the exit slip road
        if (distanceFromSlipStart >= 0 && distanceFromSlipStart < slipLength) {
          const progress = distanceFromSlipStart / slipLength; // 0 = just left main road, 1 = exited
          const offSlipPos = positionToRow(offSlip.startPosition, rowConfig.rowLength, rowConfig.rowCount);
          const offX = marginX + offSlipPos.positionInRow * this.camera.metersToPixels;
          const offRowY = baseY + offSlipPos.rowIndex * rowConfig.rowSpacing;
          const mainRoadTop = offRowY - roadWidth / 2;
          const offLength = slipLength * this.camera.metersToPixels;

          // Interpolate position along the exit slip road (going up and right - direction of travel)
          const startX = offX + 12;
          const startY = mainRoadTop + laneWidth / 2;
          const endX = offX + offLength * 0.5 + 12;
          const endY = mainRoadTop - slipHeight + 10;

          x = startX + (endX - startX) * progress;
          y = startY + (endY - startY) * progress;
          rotation = Math.atan2(endY - startY, endX - startX);
        }
      }
    }

    const width = vehicle.typeSpec.lengthMeters * this.camera.metersToPixels;
    const height = vehicle.typeSpec.widthMeters * this.camera.metersToPixels;

    ctx.save();
    ctx.translate(x, y);
    if (rotation !== 0) {
      ctx.rotate(rotation);
    }

    // Vehicle body color
    let bodyColor = vehicle.typeSpec.color;

    // Crashed vehicles are dark/damaged looking
    if (vehicle.hasCrashed) {
      bodyColor = '#333333';
    }
    // Color by speed for non-emergency, non-crashed vehicles
    else if (vehicle.typeSpec.category !== VehicleCategory.EMERGENCY) {
      const speedRatio = mpsToMph(vehicle.currentSpeedMps) / 70;
      if (speedRatio < 0.5) {
        bodyColor = this.lerpColor('#e74c3c', vehicle.typeSpec.color, speedRatio * 2);
      } else if (speedRatio > 1.1) {
        bodyColor = this.lerpColor(vehicle.typeSpec.color, '#9b59b6', Math.min(1, (speedRatio - 1) * 2));
      }
    }

    ctx.fillStyle = bodyColor;

    // Draw vehicle body
    ctx.fillRect(-width / 2, -height / 2, width, height);

    // Windscreen (front of vehicle - right side in our view since vehicles go left to right)
    if (!vehicle.hasCrashed) {
      ctx.fillStyle = '#87CEEB';
    } else {
      ctx.fillStyle = '#444444'; // Damaged windscreen
    }
    const windscreenWidth = width * 0.15;
    ctx.fillRect(width / 2 - windscreenWidth, -height / 2 + 2, windscreenWidth - 2, height - 4);

    // Brake lights (rear of vehicle - left side in our view)
    if (vehicle.isBraking || vehicle.hasCrashed) {
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(-width / 2, -height / 2 + 2, 4, 4);
      ctx.fillRect(-width / 2, height / 2 - 6, 4, 4);
    }

    // Indicators
    if (vehicle.isIndicating && !vehicle.hasCrashed) {
      const indicatorColor = this.flashState ? '#ffaa00' : '#553300';
      ctx.fillStyle = indicatorColor;

      if (vehicle.isIndicating === 'left') {
        ctx.fillRect(-width / 2, -height / 2 - 2, 8, 4);
        ctx.fillRect(width / 2 - 8, -height / 2 - 2, 8, 4);
      } else {
        ctx.fillRect(-width / 2, height / 2 - 2, 8, 4);
        ctx.fillRect(width / 2 - 8, height / 2 - 2, 8, 4);
      }
    }

    // Emergency lights
    if (vehicle.typeSpec.category === VehicleCategory.EMERGENCY && !vehicle.hasCrashed) {
      ctx.fillStyle = this.flashState ? '#0066ff' : '#ff0000';
      ctx.fillRect(-width / 4, -height / 2 - 4, width / 2, 4);
    }

    // Crashed indicator - hazard flashers
    if (vehicle.hasCrashed) {
      const hazardColor = this.flashState ? '#ffaa00' : '#553300';
      ctx.fillStyle = hazardColor;
      // All four corners flash
      ctx.fillRect(-width / 2, -height / 2 - 2, 8, 4);
      ctx.fillRect(width / 2 - 8, -height / 2 - 2, 8, 4);
      ctx.fillRect(-width / 2, height / 2 - 2, 8, 4);
      ctx.fillRect(width / 2 - 8, height / 2 - 2, 8, 4);
    }

    // Yielding indicator (for vehicles yielding to emergency)
    if (vehicle.isYieldingToEmergency && !vehicle.hasCrashed) {
      ctx.strokeStyle = '#ffaa00';
      ctx.lineWidth = 2;
      ctx.strokeRect(-width / 2 - 2, -height / 2 - 2, width + 4, height + 4);
    }

    ctx.restore();
  }

  private lerpColor(color1: string, color2: string, t: number): string {
    const c1 = this.hexToRgb(color1);
    const c2 = this.hexToRgb(color2);

    const r = Math.round(c1.r + (c2.r - c1.r) * t);
    const g = Math.round(c1.g + (c2.g - c1.g) * t);
    const b = Math.round(c1.b + (c2.b - c1.b) * t);

    return `rgb(${r},${g},${b})`;
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
      ? {
          r: parseInt(result[1], 16),
          g: parseInt(result[2], 16),
          b: parseInt(result[3], 16)
        }
      : { r: 0, g: 0, b: 0 };
  }
}
