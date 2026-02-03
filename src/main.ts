import { SimulationEngine } from './engine/SimulationEngine';
import { Renderer } from './rendering/Renderer';
import { DEFAULT_CONFIG } from './config/SimulationConfig';

class Application {
  private engine: SimulationEngine;
  private renderer: Renderer;
  private lastFrameTime: number = 0;
  private timeScales = [0.25, 0.5, 1, 2, 4];
  private currentTimeScaleIndex = 2;

  constructor() {
    // Initialize engine
    this.engine = new SimulationEngine(DEFAULT_CONFIG);

    // Initialize renderer
    const canvas = document.getElementById('simulation-canvas') as HTMLCanvasElement;
    this.renderer = new Renderer(canvas);

    // Center camera on road
    this.renderer.camera.x = -50;
    this.renderer.camera.y = canvas.height / 2 - 100;

    // Setup UI
    this.setupUI();

    // Start render loop
    this.startRenderLoop();

    // Auto-start
    this.engine.start();
    this.updatePlayPauseButton();
  }

  private setupUI(): void {
    // Start/Pause button
    document.getElementById('btn-start')?.addEventListener('click', () => {
      this.engine.toggle();
      this.updatePlayPauseButton();
    });

    // Reset button
    document.getElementById('btn-reset')?.addEventListener('click', () => {
      this.engine.reset();
      this.engine.start();
      this.updatePlayPauseButton();
    });

    // Time controls
    document.getElementById('btn-play-pause')?.addEventListener('click', () => {
      this.engine.toggle();
      this.updatePlayPauseButton();
    });

    document.getElementById('btn-slower')?.addEventListener('click', () => {
      this.changeTimeScale(-1);
    });

    document.getElementById('btn-faster')?.addEventListener('click', () => {
      this.changeTimeScale(1);
    });

    // Initial vehicles (triggers reset)
    const initialVehiclesSlider = document.getElementById('initial-vehicles') as HTMLInputElement;
    const initialVehiclesLabel = document.getElementById('initial-vehicles-label');
    initialVehiclesSlider?.addEventListener('change', () => {
      const count = parseInt(initialVehiclesSlider.value);
      this.engine.setConfig({ initialVehicleCount: count });
      if (initialVehiclesLabel) {
        initialVehiclesLabel.textContent = count.toString();
      }
      // Reset with new initial count
      this.engine.reset();
      this.engine.start();
      this.updatePlayPauseButton();
    });
    initialVehiclesSlider?.addEventListener('input', () => {
      const count = parseInt(initialVehiclesSlider.value);
      if (initialVehiclesLabel) {
        initialVehiclesLabel.textContent = count.toString();
      }
    });

    // Entry rate (vehicles entering via slip roads)
    const entryRateSlider = document.getElementById('entry-rate') as HTMLInputElement;
    const entryRateLabel = document.getElementById('entry-rate-label');
    entryRateSlider?.addEventListener('input', () => {
      const rate = parseFloat(entryRateSlider.value);
      this.engine.setConfig({ trafficDensity: rate });
      if (entryRateLabel) {
        entryRateLabel.textContent = `${Math.round(rate * 100)}%`;
      }
    });

    // Exit rate (vehicles exiting via off-slips)
    const exitRateSlider = document.getElementById('exit-rate') as HTMLInputElement;
    const exitRateLabel = document.getElementById('exit-rate-label');
    exitRateSlider?.addEventListener('input', () => {
      const rate = parseFloat(exitRateSlider.value);
      this.engine.setConfig({ baseExitProbability: rate });
      if (exitRateLabel) {
        exitRateLabel.textContent = `${Math.round(rate * 100)}%`;
      }
    });

    // Speed limit
    const speedLimitSelect = document.getElementById('speed-limit') as HTMLSelectElement;
    speedLimitSelect?.addEventListener('change', () => {
      const speedLimit = parseInt(speedLimitSelect.value);
      this.engine.setConfig({ speedLimitMph: speedLimit });
    });

    // Lane count
    const laneCountSelect = document.getElementById('lane-count') as HTMLSelectElement;
    laneCountSelect?.addEventListener('change', () => {
      const laneCount = parseInt(laneCountSelect.value);
      this.engine.setConfig({ laneCount });
    });

    // Rule toggles
    document.getElementById('enforce-speed')?.addEventListener('change', (e) => {
      this.engine.setConfig({ enforceSpeedLimits: (e.target as HTMLInputElement).checked });
    });

    document.getElementById('allow-undertaking')?.addEventListener('change', (e) => {
      this.engine.setConfig({ allowUndertaking: (e.target as HTMLInputElement).checked });
    });

    document.getElementById('hgv-lane-ban')?.addEventListener('change', (e) => {
      this.engine.setConfig({ hgvLaneRestrictions: (e.target as HTMLInputElement).checked });
    });

    // Event buttons
    document.getElementById('btn-emergency')?.addEventListener('click', () => {
      this.engine.spawnEmergencyVehicle();
    });

    document.getElementById('btn-lane-closure')?.addEventListener('click', () => {
      // Toggle closure on the rightmost lane
      const config = this.engine.getConfig();
      this.engine.toggleLaneClosure(config.laneCount - 1);
    });
  }

  private changeTimeScale(delta: number): void {
    this.currentTimeScaleIndex = Math.max(0, Math.min(this.timeScales.length - 1, this.currentTimeScaleIndex + delta));
    const scale = this.timeScales[this.currentTimeScaleIndex];
    this.engine.setConfig({ timeScale: scale });

    const display = document.getElementById('time-scale');
    if (display) {
      display.textContent = `${scale}x`;
    }
  }

  private updatePlayPauseButton(): void {
    const btn = document.getElementById('btn-play-pause');
    const startBtn = document.getElementById('btn-start');
    if (btn) {
      btn.textContent = this.engine.running ? '⏸' : '▶';
    }
    if (startBtn) {
      startBtn.textContent = this.engine.running ? 'Pause' : 'Start';
    }
  }

  private startRenderLoop(): void {
    const loop = (timestamp: number) => {
      const deltaTime = timestamp - this.lastFrameTime;
      this.lastFrameTime = timestamp;

      // Update simulation
      this.engine.update(deltaTime);

      // Render with cooldown info and simulation time
      this.renderer.render(
        this.engine.world,
        this.engine.getCooldownRemaining(),
        this.engine.getSimulationTime()
      );

      // Update stats
      this.updateStats();

      requestAnimationFrame(loop);
    };

    requestAnimationFrame(loop);
  }

  private updateStats(): void {
    const stats = this.engine.world.getStats();

    const vehicleCount = document.getElementById('stat-vehicles');
    const avgSpeed = document.getElementById('stat-avg-speed');
    const throughput = document.getElementById('stat-throughput');

    if (vehicleCount) vehicleCount.textContent = stats.vehicleCount.toString();
    if (avgSpeed) avgSpeed.textContent = `${stats.avgSpeedMph.toFixed(1)} mph`;
    if (throughput) throughput.textContent = `${stats.throughputPerMinute}/min`;
  }
}

// Initialize application when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new Application();
});
