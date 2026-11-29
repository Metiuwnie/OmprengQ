import { describe, expect, it } from "vitest";
import {
  buildClassroomQuiz,
  clampQuizRoomPosition,
  detectDoorZone,
  ROOM_BOUNDS,
} from "./classroom-quiz";

describe("classroom-quiz", () => {
  it("generates 3 quiz questions with valid options and correct door indices", () => {
    const questions = buildClassroomQuiz(
      "Nasi Putih, Ayam Goreng, Sayur Bayam",
      [
        { label: "Nasi putih", category: "karbohidrat" },
        { label: "Ayam goreng", category: "lauk_hewani" },
        { label: "Sayur bayam", category: "sayur" },
      ],
      { energyKcal: 640, proteinG: 28, fatG: 16, carbG: 90, fiberG: 6.2, ironMg: 4.5 },
      "sd_low",
    );

    expect(questions).toHaveLength(3);
    for (const [idx, q] of questions.entries()) {
      expect(q.order).toBe(idx + 1);
      expect(q.options).toHaveLength(3);
      expect([0, 1, 2]).toContain(q.correctIndex);
      expect(q.options[q.correctIndex]).toBeTruthy();
    }
  });

  it("clamps player position inside classroom bounds and keeps center corridor open", () => {
    const clampedWall = clampQuizRoomPosition(25, -20);
    expect(clampedWall.x).toBe(ROOM_BOUNDS.maxX);
    expect(clampedWall.z).toBe(ROOM_BOUNDS.minZ);

    const center = clampQuizRoomPosition(0, 0);
    expect(center).toEqual({ x: 0, z: 0 });
  });

  it("detects Door A, B, and C zones near the front wall and returns null in center", () => {
    expect(detectDoorZone(-3.1, -4.4)).toEqual({ doorIndex: 0, doorId: "A" });
    expect(detectDoorZone(0.1, -4.3)).toEqual({ doorIndex: 1, doorId: "B" });
    expect(detectDoorZone(3.0, -4.6)).toEqual({ doorIndex: 2, doorId: "C" });
    expect(detectDoorZone(0, 0)).toBeNull();
  });
});
