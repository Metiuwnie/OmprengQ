import * as THREE from "three";
import {
  type ClassroomQuizQuestion,
  clampQuizRoomPosition,
  detectDoorZone,
  DOOR_LAYOUT,
  type DoorId,
} from "./classroom-quiz";

export interface MoveVector {
  x: number;
  y: number;
}

export interface ClassroomSceneOptions {
  schoolName: string;
  menuName: string;
  initialQuestion: ClassroomQuizQuestion;
  totalQuestions: number;
  onSelectDoor: (doorIndex: 0 | 1 | 2) => void;
  onDoorApproach?: (doorIndex: 0 | 1 | 2 | null) => void;
  onXrSupportChange?: (supported: boolean) => void;
  onVrSessionChange?: (active: boolean) => void;
}

export interface ClassroomSceneController {
  setMoveInput: (vector: MoveVector) => void;
  setQuestion: (question: ClassroomQuizQuestion, questionNumber: number, totalQuestions: number) => void;
  playDoorFeedback: (doorIndex: 0 | 1 | 2, isCorrect: boolean) => void;
  resetPosition: () => void;
  toggleVrSession: () => Promise<void>;
  dispose: () => void;
}

interface NavigatorXrLike {
  isSessionSupported?: (mode: "immersive-vr") => Promise<boolean>;
  requestSession?: (
    mode: "immersive-vr",
    init?: { optionalFeatures?: string[] },
  ) => Promise<XRSession>;
}

const EYE_HEIGHT = 1.6;
const INITIAL_POS = new THREE.Vector3(0, 0, 3.7);
const INITIAL_YAW = 0;
const INITIAL_PITCH = 0.04;

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else if (line) {
      lines.push(line);
      line = word;
    } else {
      lines.push(word);
      line = "";
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawFittedWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  opts: {
    x: number;
    y: number;
    maxWidth: number;
    maxHeight: number;
    maxFontSize: number;
    minFontSize: number;
    lineHeightRatio?: number;
    verticalCenter?: boolean;
  },
) {
  const ratio = opts.lineHeightRatio ?? 1.28;
  let chosenFontSize = opts.minFontSize;
  let chosenLines: string[] = [];

  for (let size = opts.maxFontSize; size >= opts.minFontSize; size -= 2) {
    ctx.font = `bold ${size}px sans-serif`;
    const lines = wrapLines(ctx, text, opts.maxWidth);
    const totalHeight = lines.length * size * ratio;
    if (totalHeight <= opts.maxHeight) {
      chosenFontSize = size;
      chosenLines = lines;
      break;
    }
    if (size === opts.minFontSize) {
      chosenLines = lines;
    }
  }

  ctx.font = `bold ${chosenFontSize}px sans-serif`;
  const lineHeight = chosenFontSize * ratio;
  const totalHeight = chosenLines.length * lineHeight;
  let cursorY = opts.verticalCenter
    ? opts.y + Math.max(0, (opts.maxHeight - totalHeight) / 2) + chosenFontSize
    : opts.y + chosenFontSize;

  for (const line of chosenLines) {
    ctx.fillText(line, opts.x, cursorY, opts.maxWidth);
    cursorY += lineHeight;
  }
}

function paintChalkboardCanvas(
  canvas: HTMLCanvasElement,
  schoolName: string,
  questionNumber: number,
  totalQuestions: number,
  prompt: string,
  statusHint: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#1f4d36";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#9a6b3e";
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, canvas.width - 22, canvas.height - 22);

  // Clip strictly inside the green board inner border so text can never bleed out
  ctx.save();
  ctx.beginPath();
  ctx.rect(40, 32, canvas.width - 80, canvas.height - 64);
  ctx.clip();

  ctx.textAlign = "left";
  ctx.fillStyle = "#fde047";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText(
    `KUIS PAPAN TULIS • PERTANYAAN ${questionNumber}/${totalQuestions} • ${schoolName.toUpperCase()}`,
    54,
    74,
    canvas.width - 108,
  );

  ctx.fillStyle = "#ffffff";
  drawFittedWrappedText(ctx, prompt, {
    x: 54,
    y: 102,
    maxWidth: canvas.width - 108,
    maxHeight: canvas.height - 196,
    maxFontSize: 44,
    minFontSize: 22,
    lineHeightRatio: 1.26,
  });

  ctx.fillStyle = "#bbf7d0";
  ctx.font = "bold 26px sans-serif";
  ctx.fillText(statusHint, 54, canvas.height - 46, canvas.width - 108);
  ctx.restore();
}

function paintDoorPlaqueCanvas(
  canvas: HTMLCanvasElement,
  doorId: DoorId,
  optionText: string,
  accentColor: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, canvas.width, 96);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 44px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`PINTU ${doorId}`, canvas.width / 2, 64);

  ctx.save();
  ctx.beginPath();
  ctx.rect(20, 106, canvas.width - 40, canvas.height - 120);
  ctx.clip();

  ctx.fillStyle = "#1e293b";
  ctx.textAlign = "center";
  drawFittedWrappedText(ctx, optionText, {
    x: canvas.width / 2,
    y: 112,
    maxWidth: canvas.width - 56,
    maxHeight: canvas.height - 134,
    maxFontSize: 34,
    minFontSize: 18,
    lineHeightRatio: 1.26,
    verticalCenter: true,
  });
  ctx.restore();
}

function createPosterTexture(
  title: string,
  subtitle: string,
  headerColor: string,
  rows: readonly string[],
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#fffdf7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);

    ctx.fillStyle = headerColor;
    ctx.fillRect(0, 0, canvas.width, 136);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 38px sans-serif";
    ctx.fillText(title, 34, 68);
    ctx.font = "24px sans-serif";
    ctx.fillText(subtitle, 34, 108);

    ctx.font = "bold 25px sans-serif";
    let y = 212;
    for (const row of rows) {
      ctx.fillStyle = headerColor;
      ctx.beginPath();
      ctx.arc(48, y - 9, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#1e293b";
      ctx.fillText(row, 74, y);
      y += 92;
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createDoorMatTexture(doorId: DoorId, accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.roundRect(14, 14, canvas.width - 28, canvas.height - 28, 36);
    ctx.fill();

    ctx.lineWidth = 10;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
    ctx.beginPath();
    ctx.roundRect(36, 36, canvas.width - 72, canvas.height - 72, 24);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 46px sans-serif";
    ctx.fillText(`▲ PINTU ${doorId}`, canvas.width / 2, canvas.height / 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createWallClockTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(128, 128, 114, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 14;
    ctx.strokeStyle = "#2563eb";
    ctx.stroke();

    ctx.fillStyle = "#1e293b";
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2;
      const mx = 128 + Math.sin(ang) * 90;
      const my = 128 - Math.cos(ang) * 90;
      ctx.beginPath();
      ctx.arc(mx, my, i % 3 === 0 ? 6 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = "#1e293b";
    ctx.lineCap = "round";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128, 66);
    ctx.stroke();

    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(176, 128);
    ctx.stroke();

    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(128, 128, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addSideDeskSet(
  parent: THREE.Group,
  x: number,
  z: number,
  rotY: number,
  woodMat: THREE.Material,
  metalMat: THREE.Material,
  chairMat: THREE.Material,
  bookMat: THREE.Material,
  geometries: THREE.BufferGeometry[],
) {
  const topGeo = new THREE.BoxGeometry(1.08, 0.08, 0.64);
  const shelfGeo = new THREE.BoxGeometry(0.92, 0.04, 0.48);
  const deskLegGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.72, 8);
  const chairSeatGeo = new THREE.BoxGeometry(0.46, 0.06, 0.44);
  const chairLegGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.44, 8);
  const chairPostGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8);
  const chairBackGeo = new THREE.BoxGeometry(0.46, 0.24, 0.05);
  const bookGeo = new THREE.BoxGeometry(0.28, 0.045, 0.2);

  geometries.push(
    topGeo,
    shelfGeo,
    deskLegGeo,
    chairSeatGeo,
    chairLegGeo,
    chairPostGeo,
    chairBackGeo,
    bookGeo,
  );

  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const top = new THREE.Mesh(topGeo, woodMat);
  top.position.y = 0.74;
  group.add(top);

  const shelf = new THREE.Mesh(shelfGeo, woodMat);
  shelf.position.y = 0.56;
  group.add(shelf);

  for (const [lx, lz] of [
    [-0.46, -0.25],
    [0.46, -0.25],
    [-0.46, 0.25],
    [0.46, 0.25],
  ] as const) {
    const leg = new THREE.Mesh(deskLegGeo, metalMat);
    leg.position.set(lx, 0.36, lz);
    group.add(leg);
  }

  // Book resting on the desk
  const book = new THREE.Mesh(bookGeo, bookMat);
  book.position.set(0.18, 0.8, 0.04);
  book.rotation.y = 0.14;
  group.add(book);

  // Grounded chair with 4 legs touching y=0, 2 backrest posts, and backrest panel
  const chairOffsetZ = 0.62;
  const seat = new THREE.Mesh(chairSeatGeo, chairMat);
  seat.position.set(0, 0.44, chairOffsetZ);
  group.add(seat);

  for (const [cx, cz] of [
    [-0.19, chairOffsetZ - 0.18],
    [0.19, chairOffsetZ - 0.18],
    [-0.19, chairOffsetZ + 0.18],
    [0.19, chairOffsetZ + 0.18],
  ] as const) {
    const cLeg = new THREE.Mesh(chairLegGeo, metalMat);
    cLeg.position.set(cx, 0.22, cz);
    group.add(cLeg);
  }

  for (const px of [-0.18, 0.18] as const) {
    const post = new THREE.Mesh(chairPostGeo, metalMat);
    post.position.set(px, 0.64, chairOffsetZ + 0.19);
    group.add(post);
  }

  const backrest = new THREE.Mesh(chairBackGeo, chairMat);
  backrest.position.set(0, 0.76, chairOffsetZ + 0.19);
  group.add(backrest);

  parent.add(group);
}

/** Create procedural Indonesian Classroom 3-Door Quiz 3D + WebXR scene. */
export function createClassroomScene(
  container: HTMLElement,
  options: ClassroomSceneOptions,
): ClassroomSceneController {
  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 320);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.xr.enabled = true;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdbeafe);
  scene.fog = new THREE.Fog(0xdbeafe, 16, 30);

  const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 45);
  const playerRig = new THREE.Group();
  playerRig.position.copy(INITIAL_POS);
  camera.position.set(0, EYE_HEIGHT, 0);
  playerRig.add(camera);
  scene.add(playerRig);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  scene.add(new THREE.HemisphereLight(0xfffbeb, 0x93c5fd, 1.2));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.05);
  dirLight.position.set(4, 7, 5);
  scene.add(dirLight);

  const roomGroup = new THREE.Group();
  scene.add(roomGroup);

  // Ceramic Tile Floor
  const floorCanvas = document.createElement("canvas");
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext("2d");
  if (fCtx) {
    fCtx.fillStyle = "#f4f6f9";
    fCtx.fillRect(0, 0, 512, 512);
    fCtx.strokeStyle = "#d4dfec";
    fCtx.lineWidth = 4;
    for (let i = 0; i <= 512; i += 64) {
      fCtx.beginPath();
      fCtx.moveTo(i, 0);
      fCtx.lineTo(i, 512);
      fCtx.stroke();
      fCtx.beginPath();
      fCtx.moveTo(0, i);
      fCtx.lineTo(512, i);
      fCtx.stroke();
    }
  }
  const floorTex = new THREE.CanvasTexture(floorCanvas);
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(5, 5);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(floorTex);

  const floorGeo = new THREE.PlaneGeometry(12, 12);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 });
  geometries.push(floorGeo);
  materials.push(floorMat);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  roomGroup.add(floor);

  const ceilGeo = new THREE.PlaneGeometry(12, 12);
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
  geometries.push(ceilGeo);
  materials.push(ceilMat);
  const ceiling = new THREE.Mesh(ceilGeo, ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 4.75;
  roomGroup.add(ceiling);

  // Ceiling LED Light Strips + Rotating Ceiling Fans
  const lampGeo = new THREE.BoxGeometry(2.2, 0.08, 0.24);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  geometries.push(lampGeo);
  materials.push(lampMat);
  for (const [lx, lz] of [
    [-2.5, -1.5],
    [2.5, -1.5],
    [-2.5, 2.2],
    [2.5, 2.2],
  ] as const) {
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(lx, 4.71, lz);
    roomGroup.add(lamp);
  }

  const fanHubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.12, 12);
  const fanRodGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.35, 8);
  const fanBladeGeo = new THREE.BoxGeometry(1.3, 0.025, 0.16);
  const fanMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.45 });
  geometries.push(fanHubGeo, fanRodGeo, fanBladeGeo);
  materials.push(fanMat);

  const ceilingFans: THREE.Group[] = [];
  for (const fz of [-1.2, 2.2] as const) {
    const fanGroup = new THREE.Group();
    fanGroup.position.set(0, 4.42, fz);
    const rod = new THREE.Mesh(fanRodGeo, fanMat);
    rod.position.y = 0.16;
    fanGroup.add(rod);

    const spinner = new THREE.Group();
    spinner.add(new THREE.Mesh(fanHubGeo, fanMat));
    const b1 = new THREE.Mesh(fanBladeGeo, fanMat);
    spinner.add(b1);
    const b2 = new THREE.Mesh(fanBladeGeo, fanMat);
    b2.rotation.y = Math.PI / 2;
    spinner.add(b2);
    fanGroup.add(spinner);

    roomGroup.add(fanGroup);
    ceilingFans.push(spinner);
  }

  // Walls
  const wallUpperMat = new THREE.MeshStandardMaterial({ color: 0xfef9ee, roughness: 0.85 });
  const wallLowerMat = new THREE.MeshStandardMaterial({ color: 0xcbe3fb, roughness: 0.8 });
  const wallUpperGeo = new THREE.BoxGeometry(12, 3.45, 0.2);
  const wallLowerGeo = new THREE.BoxGeometry(12, 1.3, 0.22);
  geometries.push(wallUpperGeo, wallLowerGeo);
  materials.push(wallUpperMat, wallLowerMat);

  for (const [wx, wz, rotY] of [
    [0, -6, 0],
    [0, 6, Math.PI],
    [-6, 0, Math.PI / 2],
    [6, 0, -Math.PI / 2],
  ] as const) {
    const upper = new THREE.Mesh(wallUpperGeo, wallUpperMat);
    upper.position.set(wx, 3.025, wz);
    upper.rotation.y = rotY;
    roomGroup.add(upper);

    const lower = new THREE.Mesh(wallLowerGeo, wallLowerMat);
    lower.position.set(wx, 0.65, wz);
    lower.rotation.y = rotY;
    roomGroup.add(lower);
  }

  // Front Chalkboard above the 3 Doors
  const boardCanvas = document.createElement("canvas");
  boardCanvas.width = 1408;
  boardCanvas.height = 460;
  paintChalkboardCanvas(
    boardCanvas,
    options.schoolName,
    1,
    options.totalQuestions,
    options.initialQuestion.prompt,
    "Jalan menuju pintu atau pilih Pintu A, B, atau C yang benar!",
  );
  const boardTex = new THREE.CanvasTexture(boardCanvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(boardTex);

  const boardGeo = new THREE.BoxGeometry(8.6, 1.92, 0.08);
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.68 });
  geometries.push(boardGeo);
  materials.push(boardMat);
  const board = new THREE.Mesh(boardGeo, boardMat);
  board.position.set(0, 3.55, -5.85);
  roomGroup.add(board);

  // Wall Clock (top left of front wall) + Decorative Frames
  const clockTex = createWallClockTexture();
  textures.push(clockTex);
  const clockGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.06, 24);
  const clockFaceGeo = new THREE.CircleGeometry(0.34, 24);
  const clockBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const clockFaceMat = new THREE.MeshBasicMaterial({ map: clockTex });
  geometries.push(clockGeo, clockFaceGeo);
  materials.push(clockBodyMat, clockFaceMat);

  const clockBody = new THREE.Mesh(clockGeo, clockBodyMat);
  clockBody.rotation.x = Math.PI / 2;
  clockBody.position.set(-5.05, 3.85, -5.86);
  roomGroup.add(clockBody);

  const clockFace = new THREE.Mesh(clockFaceGeo, clockFaceMat);
  clockFace.position.set(-5.05, 3.85, -5.82);
  roomGroup.add(clockFace);

  // Bendera Merah Putih near front-right corner
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.05, 2.7, 10);
  const flagHalfGeo = new THREE.BoxGeometry(0.9, 0.3, 0.03);
  geometries.push(poleGeo, flagHalfGeo);
  materials.push(poleMat, redMat, whiteMat);

  const flagGroup = new THREE.Group();
  flagGroup.position.set(5.2, 0, -5.35);
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.y = 1.35;
  flagGroup.add(pole);
  const flagRed = new THREE.Mesh(flagHalfGeo, redMat);
  flagRed.position.set(-0.45, 2.48, 0);
  flagGroup.add(flagRed);
  const flagWhite = new THREE.Mesh(flagHalfGeo, whiteMat);
  flagWhite.position.set(-0.45, 2.18, 0);
  flagGroup.add(flagWhite);
  roomGroup.add(flagGroup);

  // Colorful Triangle Pennant Bunting high across the classroom
  const pennantGeo = new THREE.ConeGeometry(0.16, 0.28, 3);
  const stringGeo = new THREE.BoxGeometry(11.4, 0.02, 0.02);
  const stringMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
  const pennantColors = [0xef4444, 0xfacc15, 0x22c55e, 0x3b82f6, 0xf97316] as const;
  const pennantMats = pennantColors.map((hex) => {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6 });
    materials.push(m);
    return m;
  });
  geometries.push(pennantGeo, stringGeo);
  materials.push(stringMat);

  for (const bz of [-2.8, 1.4] as const) {
    const wire = new THREE.Mesh(stringGeo, stringMat);
    wire.position.set(0, 4.25, bz);
    roomGroup.add(wire);

    for (let i = 0; i < 14; i += 1) {
      const px = -4.9 + i * 0.75;
      const flag = new THREE.Mesh(pennantGeo, pennantMats[i % pennantMats.length]);
      flag.rotation.x = Math.PI;
      flag.position.set(px, 4.08, bz);
      roomGroup.add(flag);
    }
  }

  // Left Wall Windows & Isi Piringku Poster
  const windowFrameMat = new THREE.MeshStandardMaterial({ color: 0x8f6239, roughness: 0.7 });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x7dd3fc,
    emissiveIntensity: 0.35,
  });
  const winFrameGeo = new THREE.BoxGeometry(0.08, 1.5, 1.9);
  const winGlassGeo = new THREE.BoxGeometry(0.1, 1.32, 1.72);
  geometries.push(winFrameGeo, winGlassGeo);
  materials.push(windowFrameMat, windowGlassMat);

  for (const wz of [-2.4, 2.2]) {
    const frame = new THREE.Mesh(winFrameGeo, windowFrameMat);
    frame.position.set(-5.87, 2.55, wz);
    roomGroup.add(frame);
    const glass = new THREE.Mesh(winGlassGeo, windowGlassMat);
    glass.position.set(-5.85, 2.55, wz);
    roomGroup.add(glass);
  }

  const posterGeo = new THREE.BoxGeometry(0.06, 1.85, 1.45);
  geometries.push(posterGeo);

  const piringPosterTex = createPosterTexture(
    "ISI PIRINGKU",
    "4 Kelompok Pangan Harian",
    "#2e8b47",
    ["Makanan Pokok (Tenaga)", "Lauk Pauk (Tumbuh Kuat)", "Sayur (Serat & Vitamin)", "Buah / Susu (Pelengkap)"],
  );
  textures.push(piringPosterTex);
  const piringMat = new THREE.MeshStandardMaterial({ map: piringPosterTex, roughness: 0.7 });
  materials.push(piringMat);
  const leftPoster = new THREE.Mesh(posterGeo, piringMat);
  leftPoster.position.set(-5.86, 2.35, -0.1);
  roomGroup.add(leftPoster);

  // Right Wall Classroom Entrance Door + Healthy Habit Poster
  const roomDoorMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 });
  const roomDoorGeo = new THREE.BoxGeometry(0.08, 2.3, 1.18);
  geometries.push(roomDoorGeo);
  materials.push(roomDoorMat);
  const sideDoor = new THREE.Mesh(roomDoorGeo, roomDoorMat);
  sideDoor.position.set(5.86, 1.15, 4.05);
  roomGroup.add(sideDoor);

  const habitPosterTex = createPosterTexture(
    "POJOK SEHAT",
    "Kebiasaan Baik di Sekolah",
    "#ea580c",
    ["Cuci Tangan Sebelum Makan", "Habiskan Sayur & Lauk", "Minum Air Putih Cukup", "Cek Alergen Sebelum Makan"],
  );
  textures.push(habitPosterTex);
  const habitMat = new THREE.MeshStandardMaterial({ map: habitPosterTex, roughness: 0.7 });
  materials.push(habitMat);
  const rightPoster = new THREE.Mesh(posterGeo, habitMat);
  rightPoster.position.set(5.86, 2.35, -0.3);
  roomGroup.add(rightPoster);

  // Back Wall Mading (Majalah Dinding Sekolah) Poster
  const madingTex = createPosterTexture(
    "MADING GIZI",
    "Karya Siswa & Info MBG",
    "#2563eb",
    ["Sarapan Pagi Sebelum Sekolah", "Kenali Ragam Pangan Lokal", "Jangan Lupa Buah & Air Putih", "Semangat Belajar Bersama!"],
  );
  textures.push(madingTex);
  const madingGeo = new THREE.BoxGeometry(1.9, 2.1, 0.06);
  const madingMat = new THREE.MeshStandardMaterial({ map: madingTex, roughness: 0.7 });
  geometries.push(madingGeo);
  materials.push(madingMat);
  const backMading = new THREE.Mesh(madingGeo, madingMat);
  backMading.position.set(0, 2.35, 5.86);
  roomGroup.add(backMading);

  // Wooden Bookshelf with colorful books along back-left wall
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.7 });
  const shelfFrameGeo = new THREE.BoxGeometry(1.75, 1.45, 0.42);
  const bookSpineColors = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0x8b5cf6] as const;
  const bookSpineGeo = new THREE.BoxGeometry(0.11, 0.34, 0.28);
  geometries.push(shelfFrameGeo, bookSpineGeo);
  materials.push(woodMat);

  const bookshelf = new THREE.Mesh(shelfFrameGeo, woodMat);
  bookshelf.position.set(-3.15, 0.725, 5.55);
  roomGroup.add(bookshelf);

  for (let i = 0; i < 10; i += 1) {
    const bMat = new THREE.MeshStandardMaterial({
      color: bookSpineColors[i % bookSpineColors.length],
      roughness: 0.65,
    });
    materials.push(bMat);
    const spine = new THREE.Mesh(bookSpineGeo, bMat);
    spine.position.set(-3.8 + i * 0.14, 1.62, 5.55);
    roomGroup.add(spine);
  }

  // Potted Plants in back corners + Classroom Trash Bin
  const potGeo = new THREE.CylinderGeometry(0.28, 0.2, 0.45, 12);
  const plantGeo = new THREE.SphereGeometry(0.36, 12, 10);
  const potMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.75 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });
  geometries.push(potGeo, plantGeo);
  materials.push(potMat, leafMat);

  for (const px of [-5.15, 5.15] as const) {
    const pot = new THREE.Mesh(potGeo, potMat);
    pot.position.set(px, 0.225, 5.15);
    roomGroup.add(pot);

    const leaves = new THREE.Mesh(plantGeo, leafMat);
    leaves.position.set(px, 0.68, 5.15);
    roomGroup.add(leaves);
  }

  const binGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.56, 14);
  const binMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 });
  geometries.push(binGeo);
  materials.push(binMat);
  const trashBin = new THREE.Mesh(binGeo, binMat);
  trashBin.position.set(3.2, 0.28, 5.45);
  roomGroup.add(trashBin);

  // 6 Student Desks & Grounded Chairs (3 left, 3 right)
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.65 });
  const bookMat1 = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 });
  const bookMat2 = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 });
  materials.push(metalMat, chairMat, bookMat1, bookMat2);

  for (const [idx, dz] of ([-1.6, 0.5, 2.6] as const).entries()) {
    addSideDeskSet(
      roomGroup,
      -4.75,
      dz,
      Math.PI / 2,
      woodMat,
      metalMat,
      chairMat,
      idx % 2 === 0 ? bookMat1 : bookMat2,
      geometries,
    );
    addSideDeskSet(
      roomGroup,
      4.75,
      dz,
      -Math.PI / 2,
      woodMat,
      metalMat,
      chairMat,
      idx % 2 === 0 ? bookMat2 : bookMat1,
      geometries,
    );
  }

  // Stylized 3D Ompreng Meal Tray resting on front-left student desk (-4.75, 0.81, -1.6)
  const trayGeo = new THREE.BoxGeometry(0.52, 0.055, 0.38);
  const trayMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.4 });
  const riceGeo = new THREE.SphereGeometry(0.075, 10, 8);
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const proteinGeo = new THREE.BoxGeometry(0.12, 0.05, 0.09);
  const proteinMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 });
  const vegGeo = new THREE.SphereGeometry(0.065, 10, 8);
  const vegMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 });
  geometries.push(trayGeo, riceGeo, proteinGeo, vegGeo);
  materials.push(trayMat, riceMat, proteinMat, vegMat);

  const trayGroup = new THREE.Group();
  trayGroup.position.set(-4.75, 0.81, -1.6);
  trayGroup.rotation.y = Math.PI / 2;
  trayGroup.add(new THREE.Mesh(trayGeo, trayMat));
  const riceMesh = new THREE.Mesh(riceGeo, riceMat);
  riceMesh.position.set(-0.12, 0.04, 0.06);
  trayGroup.add(riceMesh);
  const protMesh = new THREE.Mesh(proteinGeo, proteinMat);
  protMesh.position.set(0.12, 0.04, 0.06);
  trayGroup.add(protMesh);
  const vegMesh = new THREE.Mesh(vegGeo, vegMat);
  vegMesh.position.set(-0.1, 0.04, -0.09);
  trayGroup.add(vegMesh);
  roomGroup.add(trayGroup);

  // 3 Interactive Answer Doors (Pintu A, B, C)
  const doorBaseHex: readonly [number, number, number] = [0x2563eb, 0xd97706, 0xea580c];
  const doorHeaderCss: readonly [string, string, string] = ["#2563eb", "#d97706", "#ea580c"];

  interface DoorRig {
    index: 0 | 1 | 2;
    id: DoorId;
    baseHex: number;
    pivot: THREE.Group;
    panelMat: THREE.MeshStandardMaterial;
    matMaterial: THREE.MeshBasicMaterial;
    plaqueCanvas: HTMLCanvasElement;
    plaqueTex: THREE.CanvasTexture;
    targetAngle: number;
    currentAngle: number;
    shakeUntil: number;
    wrongFlashUntil: number;
  }

  const doorRigs: DoorRig[] = [];
  const interactiveDoors: THREE.Object3D[] = [];

  const frameSideGeo = new THREE.BoxGeometry(0.14, 2.38, 0.16);
  const frameTopGeo = new THREE.BoxGeometry(1.78, 0.14, 0.16);
  const doorPanelGeo = new THREE.BoxGeometry(1.5, 2.24, 0.09);
  const plaqueGeo = new THREE.PlaneGeometry(1.3, 0.98);
  const knobGeo = new THREE.SphereGeometry(0.06, 12, 10);
  const welcomeMatGeo = new THREE.PlaneGeometry(1.7, 1.05);
  const behindGeo = new THREE.PlaneGeometry(1.5, 2.24);

  const frameWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.7 });
  const knobMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.4 });
  const behindMat = new THREE.MeshBasicMaterial({ color: 0xdcfce7 });

  geometries.push(frameSideGeo, frameTopGeo, doorPanelGeo, plaqueGeo, knobGeo, welcomeMatGeo, behindGeo);
  materials.push(frameWoodMat, knobMat, behindMat);

  DOOR_LAYOUT.forEach((spec, idx) => {
    const baseHex = doorBaseHex[idx] ?? 0x2563eb;
    const doorGroup = new THREE.Group();
    doorGroup.position.set(spec.x, 0, spec.z);

    const leftPost = new THREE.Mesh(frameSideGeo, frameWoodMat);
    leftPost.position.set(-0.82, 1.19, 0);
    doorGroup.add(leftPost);

    const rightPost = new THREE.Mesh(frameSideGeo, frameWoodMat);
    rightPost.position.set(0.82, 1.19, 0);
    doorGroup.add(rightPost);

    const lintel = new THREE.Mesh(frameTopGeo, frameWoodMat);
    lintel.position.set(0, 2.38, 0);
    doorGroup.add(lintel);

    const portalBehind = new THREE.Mesh(behindGeo, behindMat);
    portalBehind.position.set(0, 1.12, -0.06);
    doorGroup.add(portalBehind);

    const pivot = new THREE.Group();
    pivot.position.set(-0.75, 0, 0);

    const panelMat = new THREE.MeshStandardMaterial({
      color: baseHex,
      roughness: 0.55,
    });
    materials.push(panelMat);

    const panel = new THREE.Mesh(doorPanelGeo, panelMat);
    panel.position.set(0.75, 1.12, 0);
    panel.userData.doorIndex = spec.index;
    pivot.add(panel);

    const knob = new THREE.Mesh(knobGeo, knobMat);
    knob.position.set(1.34, 1.05, 0.08);
    knob.userData.doorIndex = spec.index;
    pivot.add(knob);

    const plaqueCanvas = document.createElement("canvas");
    plaqueCanvas.width = 512;
    plaqueCanvas.height = 384;
    paintDoorPlaqueCanvas(
      plaqueCanvas,
      spec.id,
      options.initialQuestion.options[spec.index] ?? "",
      doorHeaderCss[idx] ?? "#2563eb",
    );
    const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
    plaqueTex.colorSpace = THREE.SRGBColorSpace;
    textures.push(plaqueTex);

    const plaqueMat = new THREE.MeshBasicMaterial({ map: plaqueTex });
    materials.push(plaqueMat);
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.set(0.75, 1.48, 0.06);
    plaque.userData.doorIndex = spec.index;
    pivot.add(plaque);

    doorGroup.add(pivot);
    scene.add(doorGroup);

    const matTex = createDoorMatTexture(spec.id, doorHeaderCss[idx] ?? "#2563eb");
    textures.push(matTex);
    const matMaterial = new THREE.MeshBasicMaterial({
      map: matTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    materials.push(matMaterial);
    const welcomeMat = new THREE.Mesh(welcomeMatGeo, matMaterial);
    welcomeMat.rotation.x = -Math.PI / 2;
    welcomeMat.position.set(spec.x, 0.018, spec.matZ);
    welcomeMat.userData.doorIndex = spec.index;
    scene.add(welcomeMat);

    interactiveDoors.push(panel, plaque, welcomeMat);
    doorRigs.push({
      index: spec.index,
      id: spec.id,
      baseHex,
      pivot,
      panelMat,
      matMaterial,
      plaqueCanvas,
      plaqueTex,
      targetAngle: 0,
      currentAngle: 0,
      shakeUntil: 0,
      wrongFlashUntil: 0,
    });
  });

  // Lightweight 3D Confetti & Wrong-Spark Particle Pool
  const confettiPalette = [0x22c55e, 0xfacc15, 0x3b82f6, 0xf97316, 0xec4899] as const;
  const wrongSparkPalette = [0xdc2626, 0xef4444, 0xf97316] as const;
  const confettiGeo = new THREE.PlaneGeometry(0.11, 0.06);
  geometries.push(confettiGeo);

  interface Particle {
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    life: number;
  }
  const particles: Particle[] = [];

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const spawnBurst = (originX: number, palette: readonly number[], count: number, fast: boolean) => {
    if (prefersReducedMotion) return;
    for (let i = 0; i < count; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        side: THREE.DoubleSide,
      });
      materials.push(mat);
      const mesh = new THREE.Mesh(confettiGeo, mat);
      mesh.position.set(originX + (Math.random() - 0.5) * 0.9, 1.55, -4.95);
      scene.add(mesh);
      particles.push({
        mesh,
        vx: (Math.random() - 0.5) * (fast ? 4.4 : 3.4),
        vy: (fast ? 1.2 : 1.8) + Math.random() * 2.6,
        vz: 0.8 + Math.random() * 2.6,
        rx: (Math.random() - 0.5) * 11,
        ry: (Math.random() - 0.5) * 11,
        life: fast ? 0.95 : 2.2,
      });
    }
  };

  // Locomotion & Camera Controls
  let yaw = INITIAL_YAW;
  let pitch = INITIAL_PITCH;
  let cameraShakeUntil = 0;
  let moveVector: MoveVector = { x: 0, y: 0 };
  const pressedKeys = new Set<string>();
  let lastDoorZone: 0 | 1 | 2 | null = null;
  let lastZoneTriggerAt = 0;

  const euler = new THREE.Euler(pitch, yaw, 0, "YXZ");
  camera.quaternion.setFromEuler(euler);

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let dragPointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragDistance = 0;

  const onPointerDown = (event: PointerEvent) => {
    if (dragPointerId !== null) return;
    dragPointerId = event.pointerId;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragLastX = event.clientX;
    dragLastY = event.clientY;
    dragDistance = 0;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== dragPointerId) return;
    const dx = event.clientX - dragLastX;
    const dy = event.clientY - dragLastY;
    dragLastX = event.clientX;
    dragLastY = event.clientY;
    dragDistance += Math.hypot(dx, dy);

    yaw -= dx * 0.0055;
    pitch = Math.max(-0.5, Math.min(0.55, pitch - dy * 0.0045));
  };

  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerId !== dragPointerId) return;
    const totalMoved = Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY);
    dragPointerId = null;

    if (totalMoved < 10 && dragDistance < 12) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveDoors, false);
      const hitDoorIdx = hits[0]?.object.userData.doorIndex;
      if (hitDoorIdx === 0 || hitDoorIdx === 1 || hitDoorIdx === 2) {
        options.onSelectDoor(hitDoorIdx);
      }
    }
  };

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);

  const onKeyDown = (event: KeyboardEvent) => {
    pressedKeys.add(event.code);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    pressedKeys.delete(event.code);
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  const handleResize = () => {
    const nextW = Math.max(container.clientWidth, 320);
    const nextH = Math.max(container.clientHeight, 320);
    camera.aspect = nextW / nextH;
    camera.updateProjectionMatrix();
    renderer.setSize(nextW, nextH);
  };
  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(container);

  // WebXR Support Probe
  const navXr = (navigator as Navigator & { xr?: NavigatorXrLike }).xr;
  if (navXr?.isSessionSupported) {
    void navXr
      .isSessionSupported("immersive-vr")
      .then((supported) => options.onXrSupportChange?.(Boolean(supported)))
      .catch(() => options.onXrSupportChange?.(false));
  } else {
    options.onXrSupportChange?.(false);
  }

  let activeSession: XRSession | null = null;
  let lastTime = performance.now();
  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();

  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (!renderer.xr.isPresenting) {
      let camShakeX = 0;
      if (now < cameraShakeUntil && !prefersReducedMotion) {
        camShakeX = Math.sin(now * 0.065) * 0.045;
      }
      camera.position.set(camShakeX, EYE_HEIGHT, 0);
      euler.set(pitch, yaw, 0, "YXZ");
      camera.quaternion.setFromEuler(euler);
    }

    let inputX = moveVector.x;
    let inputY = moveVector.y;

    if (pressedKeys.has("KeyW") || pressedKeys.has("ArrowUp")) inputY += 1;
    if (pressedKeys.has("KeyS") || pressedKeys.has("ArrowDown")) inputY -= 1;
    if (pressedKeys.has("KeyD") || pressedKeys.has("ArrowRight")) inputX += 1;
    if (pressedKeys.has("KeyA") || pressedKeys.has("ArrowLeft")) inputX -= 1;

    if (renderer.xr.isPresenting && activeSession) {
      for (const source of activeSession.inputSources) {
        const axes = source.gamepad?.axes;
        if (axes && axes.length >= 4) {
          const ax = axes[2] ?? 0;
          const ay = axes[3] ?? 0;
          if (Math.abs(ax) > 0.15) inputX += ax;
          if (Math.abs(ay) > 0.15) inputY -= ay;
        }
      }
    }

    const mag = Math.hypot(inputX, inputY);
    if (mag > 0.01) {
      const clampedMag = Math.min(1, mag);
      const normX = (inputX / mag) * clampedMag;
      const normY = (inputY / mag) * clampedMag;

      const activeYaw = renderer.xr.isPresenting
        ? new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ").y
        : yaw;

      forwardVec.set(-Math.sin(activeYaw), 0, -Math.cos(activeYaw));
      rightVec.set(Math.cos(activeYaw), 0, -Math.sin(activeYaw));

      const speed = 3.25;
      const nextX = playerRig.position.x + (forwardVec.x * normY + rightVec.x * normX) * speed * dt;
      const nextZ = playerRig.position.z + (forwardVec.z * normY + rightVec.z * normX) * speed * dt;
      const clamped = clampQuizRoomPosition(nextX, nextZ);
      playerRig.position.x = clamped.x;
      playerRig.position.z = clamped.z;
    }

    const zone = detectDoorZone(playerRig.position.x, playerRig.position.z);
    const nextZoneIdx = zone?.doorIndex ?? null;
    if (nextZoneIdx !== lastDoorZone) {
      lastDoorZone = nextZoneIdx;
      options.onDoorApproach?.(nextZoneIdx);
      if (nextZoneIdx !== null && now - lastZoneTriggerAt > 1200) {
        lastZoneTriggerAt = now;
        options.onSelectDoor(nextZoneIdx);
      }
    }

    if (!prefersReducedMotion) {
      for (const fan of ceilingFans) {
        fan.rotation.y += dt * 3.2;
      }
    }

    // Animate door swings, shakes, and wrong crimson flash recovery
    for (const rig of doorRigs) {
      rig.currentAngle += (rig.targetAngle - rig.currentAngle) * Math.min(1, dt * 8);
      let shakeOffset = 0;
      if (now < rig.shakeUntil && !prefersReducedMotion) {
        shakeOffset = Math.sin(now * 0.055) * 0.14;
      }
      rig.pivot.rotation.y = rig.currentAngle + shakeOffset;

      if (rig.wrongFlashUntil > 0 && now >= rig.wrongFlashUntil) {
        rig.wrongFlashUntil = 0;
        if (rig.targetAngle === 0) {
          rig.panelMat.color.setHex(rig.baseHex);
          rig.matMaterial.color.setHex(0xffffff);
        }
      }
    }

    // Update 3D particles
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      if (!p) continue;
      p.life -= dt;
      p.vy -= 5.2 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      if (p.life <= 0 || p.mesh.position.y < 0.05) {
        scene.remove(p.mesh);
        particles.splice(i, 1);
      }
    }

    renderer.render(scene, camera);
  });

  return {
    setMoveInput(vector) {
      moveVector = vector;
    },
    setQuestion(question, questionNumber, totalQuestions) {
      paintChalkboardCanvas(
        boardCanvas,
        options.schoolName,
        questionNumber,
        totalQuestions,
        question.prompt,
        "Jalan menuju pintu atau pilih Pintu A, B, atau C yang benar!",
      );
      boardTex.needsUpdate = true;

      doorRigs.forEach((rig, idx) => {
        rig.targetAngle = 0;
        rig.currentAngle = 0;
        rig.wrongFlashUntil = 0;
        rig.shakeUntil = 0;
        rig.pivot.rotation.y = 0;
        rig.panelMat.color.setHex(rig.baseHex);
        rig.matMaterial.color.setHex(0xffffff);
        paintDoorPlaqueCanvas(
          rig.plaqueCanvas,
          rig.id,
          question.options[rig.index] ?? "",
          doorHeaderCss[idx] ?? "#2563eb",
        );
        rig.plaqueTex.needsUpdate = true;
      });
    },
    playDoorFeedback(doorIndex, isCorrect) {
      const rig = doorRigs[doorIndex];
      const spec = DOOR_LAYOUT[doorIndex];
      if (!rig || !spec) return;

      if (isCorrect) {
        rig.wrongFlashUntil = 0;
        rig.targetAngle = -Math.PI * 0.62;
        rig.panelMat.color.setHex(0x2e8b47);
        rig.matMaterial.color.setHex(0x86efac);
        spawnBurst(spec.x, confettiPalette, 36, false);
      } else {
        const now = performance.now();
        rig.shakeUntil = now + 520;
        rig.wrongFlashUntil = now + 800;
        rig.panelMat.color.setHex(0xdc2626);
        rig.matMaterial.color.setHex(0xfca5a5);
        cameraShakeUntil = now + 280;
        spawnBurst(spec.x, wrongSparkPalette, 18, true);
      }
    },
    resetPosition() {
      playerRig.position.copy(INITIAL_POS);
      yaw = INITIAL_YAW;
      pitch = INITIAL_PITCH;
      lastDoorZone = null;
    },
    async toggleVrSession() {
      if (activeSession) {
        await activeSession.end();
        activeSession = null;
        options.onVrSessionChange?.(false);
        return;
      }
      if (!navXr?.requestSession) return;
      const session = await navXr.requestSession("immersive-vr", {
        optionalFeatures: ["local-floor"],
      });
      activeSession = session;
      session.addEventListener("end", () => {
        activeSession = null;
        options.onVrSessionChange?.(false);
      });
      await renderer.xr.setSession(session);
      options.onVrSessionChange?.(true);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      if (activeSession) {
        void activeSession.end().catch(() => undefined);
      }
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);

      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      for (const tex of textures) tex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
