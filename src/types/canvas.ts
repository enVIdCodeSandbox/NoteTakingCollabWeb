export type ToolType =
  | 'pen'
  | 'fountain'
  | 'pencil'
  | 'highlighter'
  | 'marker'
  | 'eraser'
  | 'laser'
  | 'lasso'
  | 'hand'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'axes'
  | 'text'
  | 'math'
  | 'image'
  | 'simulation'
  | 'comment';

export type EraserMode = 'partial' | 'stroke';

export type StylusButtonAction = 'none' | 'eraser' | 'hand' | 'lasso' | 'laser';

export interface StylusButtonMap {
  barrel1: StylusButtonAction;
  barrel2: StylusButtonAction;
  eraserEnd: StylusButtonAction;
}

export type PaperTemplate =
  | 'dark-grid'
  | 'dark-dots'
  | 'dark-blank'
  | 'chalkboard'
  | 'light-grid'
  | 'light-lined'
  | 'light-dots'
  | 'light-cornell'
  | 'light-blank'
  | 'isometric';

export type CanvasMode = 'infinite' | 'paged';

export type PageSizePreset = 'letter' | 'legal' | 'tabloid' | 'a4' | 'a3' | 'a5' | 'custom';

export type CollaboratorRole = 'owner' | 'editor' | 'commenter' | 'viewer';
export type ShareLinkRole = 'none' | 'viewer' | 'commenter' | 'editor';

export interface StrokePoint {
  x: number;
  y: number;
  p: number;
  t?: number;
}

export interface Stroke {
  id: string;
  layerId: string;
  tool: 'pen' | 'fountain' | 'pencil' | 'highlighter' | 'marker' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'axes';
  color: string;
  size: number;
  opacity: number;
  points: StrokePoint[];
  createdBy?: string;
}

export interface BaseCanvasObject {
  id: string;
  layerId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  locked?: boolean;
  createdBy?: string;
}

export interface ImageObject extends BaseCanvasObject {
  type: 'image';
  src: string;
  originalFilename?: string;
  storagePath?: string;
  alt?: string;
  showFrame?: boolean;
  isPdfPage?: boolean;
  pageNumber?: number;
}

export interface VideoObject extends BaseCanvasObject {
  type: 'video';
  src: string;
  originalFilename: string;
  storagePath?: string;
  mimeType?: string;
}

export interface FileObject extends BaseCanvasObject {
  type: 'file';
  src: string;
  originalFilename: string;
  storagePath?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface TextObject extends BaseCanvasObject {
  type: 'text';
  text: string;
  color: string;
  fontSize: number;
  fontFamily?: string;
  background?: string;
}

export interface MathObject extends BaseCanvasObject {
  type: 'math';
  latex: string;
  color: string;
  fontSize: number;
  displayMode: boolean;
  background?: string;
}

export interface CustomBuilderParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface CustomOdeVar {
  name: string;
  initial: number;
  expr: string; // e.g. "a * x - b * x * y"
  color: string;
}

export interface CustomBody2D {
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mass: number;
  charge: number;
  radius: number;
  color: string;
  fixed?: boolean;
}

export interface CustomSimConfig {
  mode: 'ode' | 'physics2d' | 'code';
  equationLatex?: string;
  params: CustomBuilderParam[];
  odeVars?: CustomOdeVar[];
  bodies?: CustomBody2D[];
  physicsLaws?: {
    gravityY: number;
    drag: number;
    centralG: number;
    coulombK: number;
    springK: number;
    bounceWalls: boolean;
  };
  code?: string;
}

export interface SimulationObject extends BaseCanvasObject {
  type: 'simulation';
  simId: string; // preset key or 'user-built-sim'
  title: string;
  params: Record<string, number | string | boolean>;
  playing: boolean;
  speed: number;
  customCode?: string;
  builderConfig?: CustomSimConfig;
  modelFilename?: string;
  storagePath?: string;
}

export interface GraphExpression {
  expr: string;
  latex?: string;
  color: string;
  label?: string;
  kind?: 'explicit2d' | 'polar' | 'parametric2d' | 'surface3d';
}

export interface GraphObject extends BaseCanvasObject {
  type: 'graph';
  prompt: string;
  title: string;
  dimension: '2d' | '3d';
  expressions: GraphExpression[];
  xRange: [number, number];
  yRange: [number, number];
  zRange?: [number, number];
  notes?: string;
  animated?: boolean;
  playing?: boolean;
  yaw?: number;
  pitch?: number;
}

export type DesmosMode = '2d' | '3d' | 'scientific';

export interface DesmosObject extends BaseCanvasObject {
  type: 'desmos';
  dimension: DesmosMode;
  title: string;
  url: string;
  embedUrl: string;
  extractedExpressions?: string[];
  thumbUrl?: string;
  snapshotDataUrl?: string;
  xRange?: [number, number];
  yRange?: [number, number];
}

export type CanvasObject =
  | ImageObject
  | VideoObject
  | FileObject
  | TextObject
  | MathObject
  | SimulationObject
  | GraphObject
  | DesmosObject;

export interface CanvasComment {
  id: string;
  x: number;
  y: number;
  authorId: string;
  authorName: string;
  authorColor: string;
  text: string;
  createdAt: number;
  resolved?: boolean;
  replies?: {
    id: string;
    authorId: string;
    authorName: string;
    text: string;
    createdAt: number;
  }[];
}

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
}

export interface NotebookDocument {
  id: string;
  title: string;
  mode: CanvasMode;
  template: PaperTemplate;
  pageSizePreset?: PageSizePreset;
  pageWidthIn?: number; // default 8.5 in
  pageHeightIn?: number; // default 11 in
  pageWidth: number; // world px (8.5 * 96 = 816)
  pageHeight: number; // world px (11 * 96 = 1056)
  pageCount: number;
  infinitePages?: boolean; // auto-extend pages infinitely when scrolling/drawing
  seamlessExport?: boolean; // false = borders/separators by default
  layers: Layer[];
  strokes: Stroke[];
  objects: CanvasObject[];
  comments?: CanvasComment[];
  updatedAt: number;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  displayName: string;
  color: string;
  storageDir?: string | null;
  isAdmin?: boolean;
  envAdmin?: boolean;
  isBanned?: boolean;
  isGuest?: boolean;
  guestNotebookId?: string;
}

export interface AdminOnlineEntry {
  userId: string;
  username: string;
  email: string;
  displayName: string;
  color: string;
  isAdmin: boolean;
  envAdmin: boolean;
  isGuest: boolean;
  devices: string[];
  sheets: { notebookId: string; title: string }[];
  lastSeenAt: number;
}

export interface AdminUserEntry {
  id: string;
  username: string;
  email: string;
  displayName: string;
  color: string;
  isAdmin: boolean;
  envAdmin: boolean;
  isBanned: boolean;
  isOnline: boolean;
  createdAt: number;
  lastSeenAt: number;
  sheetCount: number;
}

export interface AdminSheetEntry {
  id: string;
  title: string;
  ownerId: string;
  ownerUsername: string;
  ownerEmail: string;
  ownerDisplayName: string;
  shareCode: string;
  shareRole: ShareLinkRole;
  updatedAt: number;
  strokeCount: number;
  objectCount: number;
}

export interface AdminOverviewResponse {
  adminEmailConfig: string;
  signupsDisabled: boolean;
  defaultMediaDir: string;
  onlineUsers: AdminOnlineEntry[];
  users: AdminUserEntry[];
  notebooks: AdminSheetEntry[];
}

export interface CollaboratorAccessEntry {
  userId: string;
  username: string;
  email: string;
  displayName: string;
  color: string;
  role: 'editor' | 'commenter' | 'viewer';
}

export interface CollaboratorPresence {
  clientId: string;
  userId: string;
  displayName: string;
  color: string;
  device: string;
  cursor?: { x: number; y: number };
  activeTool?: ToolType;
}

export interface NotebookSummary {
  id: string;
  title: string;
  ownerId: string;
  ownerName?: string;
  role: CollaboratorRole;
  shareCode: string;
  shareRole: ShareLinkRole;
  updatedAt: number;
  template?: PaperTemplate;
  mode?: CanvasMode;
  strokeCount?: number;
  objectCount?: number;
  pageCount?: number;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export const STANDARD_PAGE_SIZES: Record<
  Exclude<PageSizePreset, 'custom'>,
  { label: string; widthIn: number; heightIn: number }
> = {
  letter: { label: 'US Letter (8.5 × 11 in)', widthIn: 8.5, heightIn: 11 },
  legal: { label: 'US Legal (8.5 × 14 in)', widthIn: 8.5, heightIn: 14 },
  tabloid: { label: 'Tabloid (11 × 17 in)', widthIn: 11, heightIn: 17 },
  a4: { label: 'A4 (8.27 × 11.69 in)', widthIn: 8.27, heightIn: 11.69 },
  a3: { label: 'A3 (11.69 × 16.54 in)', widthIn: 11.69, heightIn: 16.54 },
  a5: { label: 'A5 (5.83 × 8.27 in)', widthIn: 5.83, heightIn: 8.27 },
};
