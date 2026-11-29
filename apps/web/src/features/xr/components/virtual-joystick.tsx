import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { type PointerEvent, useRef, useState } from "react";
import type { MoveVector } from "../lib/classroom-scene";

interface VirtualJoystickProps {
  onMove: (vector: MoveVector) => void;
}

const MAX_RADIUS_PX = 38;
const DEADZONE = 0.12;

/** Mobile-ergonomic pointer-captured analog joystick for 3D classroom locomotion. */
export function VirtualJoystick({ onMove }: VirtualJoystickProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const updateFromClient = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const rawDx = clientX - centerX;
    const rawDy = clientY - centerY;
    const distance = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(MAX_RADIUS_PX, distance);
    const angle = Math.atan2(rawDy, rawDx);

    const offsetX = Math.cos(angle) * clampedDist;
    const offsetY = Math.sin(angle) * clampedDist;
    setKnobOffset({ x: offsetX, y: offsetY });

    const normMag = clampedDist / MAX_RADIUS_PX;
    if (normMag < DEADZONE) {
      onMove({ x: 0, y: 0 });
      return;
    }

    onMove({
      x: offsetX / MAX_RADIUS_PX,
      y: -offsetY / MAX_RADIUS_PX,
    });
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onMove({ x: 0, y: 0 });
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromClient(event.clientX, event.clientY);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== pointerIdRef.current) return;
    updateFromClient(event.clientX, event.clientY);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== pointerIdRef.current) return;
    resetStick();
  };

  return (
    <div
      ref={padRef}
      role="application"
      aria-label="Kontrol analog gerak jalan"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className="relative flex h-28 w-28 touch-none select-none items-center justify-center rounded-full border-2 border-card/90 bg-card/80 shadow-[var(--shadow-clay-card)] backdrop-blur-sm sm:h-32 sm:w-32"
    >
      <ChevronUp
        className="pointer-events-none absolute top-1.5 h-3.5 w-3.5 text-muted-foreground"
        aria-hidden="true"
      />
      <ChevronDown
        className="pointer-events-none absolute bottom-1.5 h-3.5 w-3.5 text-muted-foreground"
        aria-hidden="true"
      />
      <ChevronLeft
        className="pointer-events-none absolute left-1.5 h-3.5 w-3.5 text-muted-foreground"
        aria-hidden="true"
      />
      <ChevronRight
        className="pointer-events-none absolute right-1.5 h-3.5 w-3.5 text-muted-foreground"
        aria-hidden="true"
      />

      <div
        aria-hidden="true"
        style={{ transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)` }}
        className="pointer-events-none flex h-12 w-12 items-center justify-center rounded-full bg-sky text-sky-foreground shadow-[var(--shadow-clay-sky)] transition-transform duration-75 motion-reduce:transition-none"
      >
        <span className="h-3.5 w-3.5 rounded-full bg-card/85" />
      </div>
    </div>
  );
}
