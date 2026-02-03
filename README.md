# UK Traffic Simulator

A 2D top-down traffic simulation that models realistic UK motorway traffic behavior, including multiple vehicle types, driver characteristics, lane discipline, and traffic rules. Designed to help answer questions about traffic efficiency and throughput under different conditions.

## Features

### Vehicle Types

| Type | Max Speed | Length | Characteristics |
|------|-----------|--------|-----------------|
| Car | 120 mph | 4.5m | Standard vehicle, can use all lanes |
| Van | 100 mph | 5.5m | Slightly slower acceleration |
| Lorry (HGV) | 60 mph | 16.5m | Cannot use outer lane on 3+ lane roads |
| Coach | 70 mph | 12m | Long vehicle, moderate speed |
| Motorbike | 140 mph | 2.2m | Fast acceleration, small size |
| Car with Trailer | 60 mph | 8m | Reduced speed capability |
| Emergency Vehicle | 140 mph | 5.5m | Other traffic yields, flashing lights |

### Driver Behavior System

Drivers are not uniform - each has individual characteristics:

**Age Categories:**
- **Young (17-25)**: 20% of drivers - more likely to be aggressive, faster reactions
- **Middle (26-60)**: 60% of drivers - balanced behavior
- **Elderly (61+)**: 20% of drivers - more likely to be cautious, slower reactions

**Personality Types:**
- **Aggressive**: Speeds more, follows closer, changes lanes frequently
- **Normal**: Follows rules most of the time
- **Cautious**: Drives slower, keeps larger gaps, rarely changes lanes

**Important**: Not all young drivers are aggressive and not all elderly drivers are slow. Personalities are probabilistically assigned, creating realistic variation.

**Driver Factors:**
- `speedTendency`: How fast they want to drive relative to limit (0.7 - 1.3)
- `followingDistanceFactor`: Gap kept to vehicle ahead (0.5 - 1.8)
- `reactionTimeMultiplier`: How quickly they respond (0.6 - 2.0)
- `laneChangeAggressiveness`: How often they change lanes (0.3 - 1.8)
- `ruleCompliance`: Probability of following rules (0.3 - 1.0)

### UK Traffic Rules

The simulation follows UK Highway Code rules:

1. **Drive on the left** - Lane 0 is the leftmost (slow) lane
2. **Overtake on the right** - Move to higher-numbered lanes to pass
3. **No undertaking** - Passing on the left is against rules (can be toggled)
4. **Keep left unless overtaking** - Vehicles return to left lane when clear
5. **HGV lane restrictions** - Lorries cannot use the rightmost lane on roads with 3+ lanes

### Collision System

Vehicles can crash into each other based on reaction times:

1. **Reaction Time Delay**: When a vehicle detects danger, there's a delay before braking based on the driver's reaction time
2. **Emergency Braking**: Once the driver reacts, maximum braking is applied
3. **Collision Detection**: If front of one vehicle meets rear of another, both crash
4. **Chain Reactions**: Crashed vehicles stop, potentially causing vehicles behind to also crash
5. **Crashed State**: Crashed vehicles display as dark grey with hazard lights

### Road Features

- **Configurable lanes**: 2-6 lanes
- **Lane closures**: Close any lane to simulate roadworks/accidents
- **Slip roads**: Entry and exit points for traffic (visual only currently)
- **Variable road length**: 3km default

### Emergency Vehicles

- Spawn periodically or manually via button
- Travel at high speed (90-110 mph)
- Other vehicles detect them within 200m
- Nearby vehicles yield by moving left and slowing down
- Once emergency passes, normal driving resumes

## Controls

### Simulation Controls
- **Start/Pause**: Toggle simulation running
- **Reset**: Clear all vehicles and restart

### Time Controls
- **Slower (<<)**: Decrease simulation speed
- **Play/Pause**: Toggle running
- **Faster (>>)**: Increase simulation speed
- **Speed options**: 0.25x, 0.5x, 1x, 2x, 4x

### Traffic Settings
- **Traffic Density**: 10% - 100% (affects spawn rate)
- **Speed Limit**: 30, 50, 60, or 70 mph
- **Lane Count**: 2-6 lanes

### Rule Toggles
- **Enforce Speed Limits**: Compliant drivers respect the limit
- **Allow Undertaking**: Permit passing on the left
- **HGV Lane Restrictions**: Prevent lorries using outer lane

### Event Buttons
- **Spawn Emergency Vehicle**: Add an emergency vehicle immediately
- **Toggle Lane Closure**: Close/open the rightmost lane

### Camera Controls
- **Pan**: Click and drag to move the view
- **Zoom**: Mouse wheel to zoom in/out

## Visual Indicators

### Vehicle Colors
- **By type**: Each vehicle type has a distinct color
- **By speed**:
  - Reddish = slow (< 35 mph)
  - Normal color = cruising speed
  - Purple tint = speeding (> 77 mph)
- **Crashed**: Dark grey

### Lights
- **Brake lights**: Red lights at rear when braking
- **Indicators**: Orange flashing when changing lanes
- **Emergency lights**: Blue/red alternating flash
- **Hazard lights**: All corners flashing (crashed vehicles)

### Road Markings
- **White dashed lines**: Lane dividers
- **Solid edge lines**: Road boundaries
- **Red shaded area**: Lane closure zone
- **Orange dots**: Closure markers/cones

## Statistics

The panel shows real-time statistics:
- **Vehicles**: Current number on road
- **Avg Speed**: Mean speed of all vehicles
- **Throughput**: Vehicles exiting per minute

## Technical Details

### Technology Stack
- **TypeScript**: Type-safe JavaScript
- **Vite**: Fast development server and bundler
- **HTML5 Canvas**: 2D rendering
- **No frameworks**: Vanilla TypeScript for simplicity

### Physics Model

The simulation uses the **Intelligent Driver Model (IDM)** for car-following behavior:
- Vehicles accelerate toward their desired speed
- They decelerate based on gap and speed difference to vehicle ahead
- Natural, smooth acceleration/deceleration curves

### Project Structure

```
TrafficSim/
├── index.html              # Main HTML with UI structure
├── package.json            # Dependencies
├── tsconfig.json           # TypeScript config
├── vite.config.ts          # Vite config
├── src/
│   ├── main.ts             # Application entry point
│   ├── types.ts            # TypeScript interfaces
│   ├── config/
│   │   ├── SimulationConfig.ts  # Default settings
│   │   └── VehicleSpecs.ts      # Vehicle definitions
│   ├── models/
│   │   ├── Vehicle.ts      # Vehicle creation
│   │   ├── Driver.ts       # Driver profile generation
│   │   └── Road.ts         # Road/lane structures
│   ├── engine/
│   │   ├── SimulationEngine.ts  # Main simulation loop
│   │   └── SimulationWorld.ts   # World state management
│   ├── rendering/
│   │   ├── Renderer.ts     # Canvas rendering
│   │   └── Camera.ts       # Pan/zoom controls
│   └── utils/
│       └── math.ts         # Utility functions
└── styles/
    └── main.css            # Styling
```

## Running the Simulation

### Prerequisites
- Node.js 18+
- npm

### Installation

```bash
cd TrafficSim
npm install
```

### Development

```bash
npm run dev
```

Opens at http://localhost:5173

### Build

```bash
npm run build
```

## Experiments to Try

### 1. Effect of Undertaking Rules
Toggle "Allow Undertaking" and observe:
- Does traffic flow faster when vehicles can pass on either side?
- Are there more lane changes?
- Does it cause more congestion in certain scenarios?

### 2. Lane Closure Response
Click "Toggle Lane Closure" and watch:
- How quickly do vehicles merge?
- Do chain-reaction crashes occur?
- How does traffic density affect merge success?

### 3. Emergency Vehicle Response
Spawn an emergency vehicle and observe:
- Do all vehicles yield appropriately?
- Does yielding cause secondary congestion?
- How long until normal flow resumes?

### 4. Speed Limit Effects
Try different speed limits:
- Does lower limit reduce crashes?
- How does it affect throughput?
- Do aggressive drivers cause more problems at higher limits?

### 5. High Density Traffic
Set density to 100% and observe:
- How do reaction times affect crash frequency?
- Which lane flows fastest?
- Do HGV restrictions help or hinder flow?

## Configuration

Default settings can be modified in `src/config/SimulationConfig.ts`:

```typescript
export const DEFAULT_CONFIG: SimulationConfig = {
  tickRateHz: 60,           // Physics updates per second
  timeScale: 1.0,           // 1.0 = real-time
  trafficDensity: 0.7,      // 70% spawn probability
  vehicleSpawnRate: 120,    // Vehicles per minute
  maxVehicles: 400,         // Maximum on road
  roadLengthKm: 3,          // Road length
  laneCount: 3,             // Number of lanes
  speedLimitMph: 70,        // Speed limit
  enforceSpeedLimits: true, // Drivers respect limit
  allowUndertaking: false,  // No passing on left
  hgvLaneRestrictions: true,// Lorries restricted
  emergencyFrequencyPerHour: 2
};
```

Vehicle specifications can be modified in `src/config/VehicleSpecs.ts`.

## License

MIT
