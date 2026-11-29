import type { Level, NutrientTotals } from "@mbg/shared";
import {
  generateDailyQuiz,
  type QuizMenuItem,
} from "@/features/gamification/lib/gamification-engine";

export const ROOM_BOUNDS = {
  minX: -5.1,
  maxX: 5.1,
  minZ: -4.75,
  maxZ: 5.0,
} as const;

export type DoorId = "A" | "B" | "C";

export interface DoorSpec {
  id: DoorId;
  index: 0 | 1 | 2;
  x: number;
  z: number;
  matZ: number;
}

export const DOOR_LAYOUT: readonly [DoorSpec, DoorSpec, DoorSpec] = [
  { id: "A", index: 0, x: -3.2, z: -5.72, matZ: -4.65 },
  { id: "B", index: 1, x: 0, z: -5.72, matZ: -4.65 },
  { id: "C", index: 2, x: 3.2, z: -5.72, matZ: -4.65 },
] as const;

export interface ClassroomQuizQuestion {
  id: string;
  order: 1 | 2 | 3;
  prompt: string;
  options: readonly [string, string, string];
  correctIndex: 0 | 1 | 2;
  positiveFeedback: string;
}

const SIDE_DESK_OBSTACLES: readonly {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}[] = [
  { minX: -5.5, maxX: -3.95, minZ: -2.35, maxZ: 3.35 },
  { minX: 3.95, maxX: 5.5, minZ: -2.35, maxZ: 3.35 },
];

function hashSeed(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

/** Build 3 quiz questions from today's menu with deterministically varied A/B/C answer doors. */
export function buildClassroomQuiz(
  menuName: string,
  items: readonly QuizMenuItem[],
  totals: NutrientTotals,
  level: Level,
): ClassroomQuizQuestion[] {
  const baseQuestions = generateDailyQuiz(menuName, items, totals, level).slice(0, 3);

  return baseQuestions.map((q, qIdx) => {
    const rawOptions: [string, string, string] = [
      q.options[0] ?? "Pilihan A",
      q.options[1] ?? "Pilihan B",
      q.options[2] ?? "Pilihan C",
    ];
    const correctAnswer = rawOptions[q.correctIndex] ?? rawOptions[0];
    const shift = (hashSeed(`${menuName}:${q.id}`) + qIdx) % 3;
    const rotated: [string, string, string] = [
      rawOptions[(3 - shift) % 3] ?? rawOptions[0],
      rawOptions[(4 - shift) % 3] ?? rawOptions[1],
      rawOptions[(5 - shift) % 3] ?? rawOptions[2],
    ];
    const nextCorrectIdx = Math.max(0, rotated.indexOf(correctAnswer)) as 0 | 1 | 2;

    return {
      id: q.id,
      order: ((qIdx + 1) as 1 | 2 | 3),
      prompt: q.prompt,
      options: rotated,
      correctIndex: nextCorrectIdx,
      positiveFeedback: q.positiveFeedback,
    };
  });
}

/** Clamp player XZ position inside the Indonesian classroom bounds while keeping center open. */
export function clampQuizRoomPosition(x: number, z: number): { x: number; z: number } {
  let nextX = Math.min(ROOM_BOUNDS.maxX, Math.max(ROOM_BOUNDS.minX, x));
  let nextZ = Math.min(ROOM_BOUNDS.maxZ, Math.max(ROOM_BOUNDS.minZ, z));

  for (const box of SIDE_DESK_OBSTACLES) {
    if (nextX > box.minX && nextX < box.maxX && nextZ > box.minZ && nextZ < box.maxZ) {
      const distLeft = Math.abs(nextX - box.minX);
      const distRight = Math.abs(box.maxX - nextX);
      const distFront = Math.abs(nextZ - box.minZ);
      const distBack = Math.abs(box.maxZ - nextZ);
      const minDist = Math.min(distLeft, distRight, distFront, distBack);

      if (minDist === distLeft) nextX = box.minX;
      else if (minDist === distRight) nextX = box.maxX;
      else if (minDist === distFront) nextZ = box.minZ;
      else nextZ = box.maxZ;
    }
  }

  return { x: nextX, z: nextZ };
}

/** Detect when the player steps onto Door A, B, or C welcome mat. */
export function detectDoorZone(
  x: number,
  z: number,
): { doorIndex: 0 | 1 | 2; doorId: DoorId } | null {
  if (z > -4.0) return null;

  for (const door of DOOR_LAYOUT) {
    if (Math.abs(x - door.x) <= 1.05) {
      return { doorIndex: door.index, doorId: door.id };
    }
  }

  return null;
}
