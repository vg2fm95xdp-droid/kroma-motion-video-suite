export type ActiveTab = 'edit' | 'filters' | 'light' | 'art' | 'gif';
export type EditSubTab = 'timeline' | 'color' | 'audio' | 'titles';

export type TransitionType = 'cut' | 'dissolve' | 'dip-black' | 'dip-white' | 'wipe';
export type DemoSceneId = 'golden-coast' | 'tokyo-rain' | 'studio-portrait';

export type CropAspect = 'original' | '16:9' | '9:16' | '1:1' | '4:5' | '2.39:1';

export type CurveChannel = 'rgb' | 'r' | 'g' | 'b';

export interface CurvePoint {
  x: number;
  y: number;
}

export interface ToneCurvesState {
  rgb: CurvePoint[];
  r: CurvePoint[];
  g: CurvePoint[];
  b: CurvePoint[];
}

export interface VideoClip {
  id: string;
  name: string;
  sourceType: 'demo' | 'file';
  demoScene?: DemoSceneId;
  objectUrl?: string;
  mimeType?: string;
  naturalWidth: number;
  naturalHeight: number;
  sourceDuration: number;
  trimStart: number;
  trimEnd: number;
  speed: number;
  reversed: boolean;
  transitionIn: TransitionType;
  transitionDuration: number;
  muted: boolean;
  volume: number;
  accentColor: string;
}

export interface ColorGradeState {
  exposure: number; // -2.0 to +2.0 EV
  contrast: number; // -100 to 100
  highlights: number; // -100 to 100
  shadows: number; // -100 to 100
  whites: number; // -100 to 100
  blacks: number; // -100 to 100
  vibrance: number; // -100 to 100
  saturation: number; // -100 to 100
  clarity: number; // -100 to 100
  sharpen: number; // 0 to 100
  vignette: number; // 0 to 100
  curves: ToneCurvesState;
  cropAspect: CropAspect;
  zoom: number; // 1.0 to 3.0
  panX: number; // -100 to 100
  panY: number; // -100 to 100
  rotation: number; // 0 | 90 | 180 | 270
  flipH: boolean;
  flipV: boolean;
  straighten: number; // -15 to 15 deg
}

export type FilterCategory = 'All' | 'Favorites' | 'Cinema' | 'Film Stock' | 'Editorial' | 'Retro' | 'B&W' | 'My LUTs';

export interface FilterAdjustments {
  contrast?: number;
  saturation?: number;
  exposure?: number;
  temperature?: number; // -1 to 1 shift
  tint?: number; // -1 to 1 shift
  fade?: number; // 0 to 40 lifted black point
  redGain?: number;
  greenGain?: number;
  blueGain?: number;
  shadowTint?: [number, number, number];
  highlightTint?: [number, number, number];
  grayscale?: boolean;
  sepia?: number;
  vignette?: number;
}

export interface FilterPreset {
  id: string;
  name: string;
  category: Exclude<FilterCategory, 'All' | 'Favorites' | 'My LUTs'>;
  description: string;
  swatches: [string, string, string];
  adjust: FilterAdjustments;
}

export interface FilterState {
  activeFilterId: string;
  intensity: number; // 0 to 100
}

export type RelightMode =
  | 'none'
  | 'golden-rim'
  | 'studio-key'
  | 'anamorphic-streak'
  | 'window-beam'
  | 'duotone-neon'
  | 'spotlight';

export type LightLeakMode =
  | 'none'
  | 'prism-amber'
  | 'edge-burn'
  | 'sunburst'
  | 'anamorphic-blue'
  | 'crimson-leak';

export type TextureMode =
  | 'none'
  | 'vhs-scan'
  | 'cotton-paper'
  | 'woven-canvas'
  | 'edge-frost'
  | 'cinema-bars-239'
  | 'cinema-bars-185';

export type BlendModeOption = 'overlay' | 'soft-light' | 'screen' | 'multiply';

export interface LightRoomState {
  kelvin: number; // 2000 to 10000
  tint: number; // -100 to 100
  relightMode: RelightMode;
  relightIntensity: number; // 0 to 100
  relightX: number; // 0 to 1
  relightY: number; // 0 to 1
  relightWarmth: number; // -100 to 100
  relightRadius: number; // 20 to 120
  splitShadowsHue: number; // 0 to 360
  splitShadowsSat: number; // 0 to 100
  splitMidtonesHue: number; // 0 to 360
  splitMidtonesSat: number; // 0 to 100
  splitHighlightsHue: number; // 0 to 360
  splitHighlightsSat: number; // 0 to 100
  splitBalance: number; // -100 to 100
  leakMode: LightLeakMode;
  leakIntensity: number; // 0 to 100
  grainAmount: number; // 0 to 100
  grainSize: number; // 1 to 3
  grainAnimated: boolean;
  dustScratches: number; // 0 to 100
  halation: number; // 0 to 100
  chromaticAberration: number; // 0 to 100
  textureMode: TextureMode;
  textureOpacity: number; // 0 to 100
  textureBlend: BlendModeOption;
}

export type ArtStyleMode =
  | 'none'
  | 'graphite-pencil'
  | 'charcoal'
  | 'color-pencil'
  | 'anime-cel'
  | 'manga-ink'
  | 'comic-pop'
  | 'watercolor'
  | 'blueprint';

export type FrameBoilRate = 'off' | '12fps' | '8fps';

export interface ArtStudioState {
  mode: ArtStyleMode;
  strength: number; // 0 to 100
  inkWeight: number; // 0 to 100
  detail: number; // 0 to 100
  celLevels: number; // 2 to 8
  paperTooth: number; // 0 to 100
  frameBoil: FrameBoilRate;
}

export interface AudioMixState {
  masterVolume: number; // 0 to 150 (%)
  muted: boolean;
  fadeIn: number; // 0 to 3s
  fadeOut: number; // 0 to 3s
  bassDb: number; // -12 to 12
  midDb: number; // -12 to 12
  trebleDb: number; // -12 to 12
  voiceClarity: boolean;
}

export type TitleStyle = 'none' | 'minimal' | 'lower-third' | 'subtitle' | 'vhs-stamp' | 'timecode';
export type TitlePosition = 'top' | 'center' | 'bottom';
export type TitleFont = 'sans' | 'mono' | 'serif';

export interface TitleOverlayState {
  style: TitleStyle;
  text: string;
  subtext: string;
  position: TitlePosition;
  font: TitleFont;
  scale: number; // 60 to 160
  opacity: number; // 0 to 100
  color: string;
  startTime: number;
  endTime: number;
  showTimecodeBurnIn: boolean;
}

export interface VideoRecipe {
  color: ColorGradeState;
  filter: FilterState;
  light: LightRoomState;
  art: ArtStudioState;
  audio: AudioMixState;
  titles: TitleOverlayState;
}

export interface CustomPreset {
  id: string;
  name: string;
  createdAt: number;
  recipe: VideoRecipe;
}

export type GifDirection = 'forward' | 'reverse' | 'boomerang';

export interface GifConfig {
  startTime: number;
  endTime: number;
  fps: number; // 6 | 10 | 12 | 15
  width: number; // 240 | 320 | 420 | 480
  maxColors: 64 | 128 | 256;
  speed: number; // 0.5 | 1 | 1.5 | 2
  direction: GifDirection;
  loopForever: boolean;
}

export interface GifResult {
  blob: Blob;
  url: string;
  width: number;
  height: number;
  frameCount: number;
  sizeBytes: number;
  durationSec: number;
}

export type ExportResolution = '1080p' | '720p' | '480p';
export type ExportFps = 24 | 30 | 60;

export interface ExportConfig {
  resolution: ExportResolution;
  fps: ExportFps;
  bitrateMbps: number;
  includeAudio: boolean;
  filename: string;
}

export interface ExportMeta {
  formatLabel: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  sizeBytes: number;
  filename: string;
}

export interface EmailDraft {
  to: string;
  cc: string;
  subject: string;
  body: string;
  includeSpecsFooter: boolean;
}

export interface ScopeData {
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
  waveform: number[];
  shadowClipPct: number;
  highlightClipPct: number;
}

export interface MonitorOverlayOptions {
  ruleOfThirds: boolean;
  safeMargins: boolean;
  splitCompare: boolean;
  splitPosition: number; // 0 to 1
  peekOriginal: boolean;
  eyedropperActive: boolean;
  showScopesOverlay: boolean;
}
