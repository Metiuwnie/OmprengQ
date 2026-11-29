import type { Level } from "@mbg/shared";
import {
  ArrowLeft,
  CheckCircle2,
  Glasses,
  Keyboard,
  PartyPopper,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotFoundError } from "@/features/public/api/public-api";
import { usePublicTodayQuery } from "@/features/public/hooks/use-public-menu";
import { readStoredLevel } from "@/features/public/lib/level-storage";
import { trackAnonymousEvent } from "@/features/public/lib/usage-events";
import { VirtualJoystick } from "@/features/xr/components/virtual-joystick";
import {
  buildClassroomQuiz,
  type ClassroomQuizQuestion,
  DOOR_LAYOUT,
} from "@/features/xr/lib/classroom-quiz";
import {
  type ClassroomSceneController,
  createClassroomScene,
  type MoveVector,
} from "@/features/xr/lib/classroom-scene";
import { useGamificationStore } from "@/stores/gamification";
import { useProfileStore } from "@/stores/profiles";

const CONFETTI_PIECES = [
  { left: "10%", top: "55%", cx: "-60px", cy: "-140px", rot: "-160deg", color: "bg-primary" },
  { left: "18%", top: "50%", cx: "-35px", cy: "-170px", rot: "145deg", color: "bg-accent" },
  { left: "26%", top: "58%", cx: "-80px", cy: "-115px", rot: "-200deg", color: "bg-sky" },
  { left: "34%", top: "52%", cx: "-20px", cy: "-180px", rot: "120deg", color: "bg-coral" },
  { left: "42%", top: "56%", cx: "15px", cy: "-165px", rot: "-150deg", color: "bg-accent" },
  { left: "50%", top: "50%", cx: "0px", cy: "-190px", rot: "210deg", color: "bg-primary" },
  { left: "58%", top: "54%", cx: "32px", cy: "-160px", rot: "-135deg", color: "bg-sky" },
  { left: "66%", top: "58%", cx: "58px", cy: "-135px", rot: "175deg", color: "bg-coral" },
  { left: "74%", top: "52%", cx: "76px", cy: "-118px", rot: "-190deg", color: "bg-accent" },
  { left: "82%", top: "56%", cx: "48px", cy: "-168px", rot: "140deg", color: "bg-primary" },
  { left: "22%", top: "68%", cx: "-52px", cy: "-125px", rot: "190deg", color: "bg-coral" },
  { left: "38%", top: "70%", cx: "-24px", cy: "-145px", rot: "-155deg", color: "bg-sky" },
  { left: "62%", top: "68%", cx: "36px", cy: "-150px", rot: "165deg", color: "bg-primary" },
  { left: "78%", top: "70%", cx: "62px", cy: "-122px", rot: "-170deg", color: "bg-accent" },
  { left: "48%", top: "66%", cx: "-12px", cy: "-155px", rot: "135deg", color: "bg-sky" },
  { left: "54%", top: "66%", cx: "18px", cy: "-148px", rot: "-145deg", color: "bg-coral" },
] as const;

function HudConfettiBurst({ burstKey }: { burstKey: number }) {
  if (burstKey === 0) return null;
  return (
    <div
      key={burstKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-40 overflow-hidden"
    >
      {CONFETTI_PIECES.map((piece, idx) => {
        const style = {
          left: piece.left,
          top: piece.top,
          "--cx": piece.cx,
          "--cy": piece.cy,
          "--rot": piece.rot,
        } as CSSProperties;
        return (
          <span
            key={idx}
            style={style}
            className={`confetti-piece absolute h-3.5 w-3.5 rounded-sm ${piece.color} shadow-sm`}
          />
        );
      })}
    </div>
  );
}

/** Interactive 3-question, 3-door Indonesian classroom quiz in 3D / WebXR. */
export function PublicClassroomXrPage() {
  const { slug } = useParams<{ slug: string }>();
  const todayQuery = usePublicTodayQuery(slug);
  const activeProfileId = useProfileStore((s) => s.activeId ?? s.profiles[0]?.id ?? "tamu");
  const recordQuizProgress = useGamificationStore((s) => s.recordQuizProgress);
  const markQuizCompleted = useGamificationStore((s) => s.markQuizCompleted);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ClassroomSceneController | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [nearDoorIndex, setNearDoorIndex] = useState<0 | 1 | 2 | null>(null);
  const [feedback, setFeedback] = useState<{ type: "correct" | "wrong"; message: string } | null>(
    null,
  );
  const [celebrationKey, setCelebrationKey] = useState(0);
  const [wrongEffectKey, setWrongEffectKey] = useState(0);
  const [xrSupported, setXrSupported] = useState(false);
  const [vrActive, setVrActive] = useState(false);
  const [webglError, setWebglError] = useState(false);

  const data = todayQuery.data;
  const allowedLevels = data?.school.levels ?? [];
  const activeLevel: Level =
    (allowedLevels.length > 0 ? readStoredLevel(allowedLevels) : null) ??
    allowedLevels[0] ??
    "sd_low";

  const activePortion = data?.menu?.portions[activeLevel];
  const menuName = data?.menu?.name;

  const questions = useMemo<ClassroomQuizQuestion[]>(() => {
    if (!menuName || !activePortion) return [];
    return buildClassroomQuiz(menuName, activePortion.items, activePortion.totals, activeLevel);
  }, [menuName, activePortion, activeLevel]);

  const currentQuestion = questions[currentIdx] ?? questions[0] ?? null;

  // Keep latest handler values in refs so the 3D scene callbacks stay stable.
  const quizStateRef = useRef({
    currentIdx,
    questions,
    quizFinished,
    isTransitioning,
    data,
    activePortion,
    activeProfileId,
  });

  useEffect(() => {
    quizStateRef.current = {
      currentIdx,
      questions,
      quizFinished,
      isTransitioning,
      data,
      activePortion,
      activeProfileId,
    };
  }, [currentIdx, questions, quizFinished, isTransitioning, data, activePortion, activeProfileId]);

  useEffect(() => {
    if (celebrationKey === 0) return;
    const t = window.setTimeout(() => setCelebrationKey(0), 1700);
    return () => window.clearTimeout(t);
  }, [celebrationKey]);

  useEffect(() => {
    if (wrongEffectKey === 0) return;
    const t = window.setTimeout(() => setWrongEffectKey(0), 650);
    return () => window.clearTimeout(t);
  }, [wrongEffectKey]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
    };
  }, []);

  const handleChooseDoor = useCallback(
    (doorIndex: 0 | 1 | 2) => {
      const state = quizStateRef.current;
      const q = state.questions[state.currentIdx];
      if (!q || state.quizFinished || state.isTransitioning) return;

      const doorLabel = DOOR_LAYOUT[doorIndex]?.id ?? "A";
      const isCorrect = doorIndex === q.correctIndex;
      controllerRef.current?.playDoorFeedback(doorIndex, isCorrect);

      if (isCorrect) {
        setIsTransitioning(true);
        const nextSolved = Math.max(solvedCount, state.currentIdx + 1);
        setSolvedCount(nextSolved);
        if (state.data?.menu) {
          recordQuizProgress(state.activeProfileId, state.data.menu.date, nextSolved);
        }
        setCelebrationKey((k) => k + 1);
        setFeedback({
          type: "correct",
          message: `Pintu ${doorLabel} Benar! ${q.positiveFeedback}`,
        });

        if (advanceTimerRef.current !== null) {
          window.clearTimeout(advanceTimerRef.current);
        }

        if (state.currentIdx < state.questions.length - 1) {
          const nextIdx = state.currentIdx + 1;
          advanceTimerRef.current = window.setTimeout(() => {
            const nextQuestion = state.questions[nextIdx];
            setCurrentIdx(nextIdx);
            setFeedback(null);
            setIsTransitioning(false);
            if (nextQuestion) {
              controllerRef.current?.setQuestion(
                nextQuestion,
                nextIdx + 1,
                state.questions.length,
              );
              controllerRef.current?.resetPosition();
            }
          }, 1650);
        } else {
          advanceTimerRef.current = window.setTimeout(() => {
            setQuizFinished(true);
            setIsTransitioning(false);
            setCelebrationKey((k) => k + 1);
            if (state.data?.menu && state.activePortion) {
              markQuizCompleted(
                state.activeProfileId,
                state.data.menu.date,
                state.activePortion.items,
              );
              trackAnonymousEvent({
                schoolSlug: state.data.school.slug,
                date: state.data.menu.date,
                type: "quiz_done",
              });
            }
          }, 1250);
        }
      } else {
        setWrongEffectKey((k) => k + 1);
        setFeedback({
          type: "wrong",
          message: `Pintu ${doorLabel}: Jawaban kamu salah! Yuk coba pilih pintu jawaban lainnya.`,
        });
      }
    },
    [markQuizCompleted, recordQuizProgress, solvedCount],
  );

  // Initialize 3D Indonesian Classroom Scene once menu & questions are ready
  useEffect(() => {
    const host = canvasHostRef.current;
    const firstQ = questions[0];
    if (!host || !data?.menu || !activePortion || !firstQ) return;

    try {
      const controller = createClassroomScene(host, {
        schoolName: data.school.name,
        menuName: data.menu.name,
        initialQuestion: firstQ,
        totalQuestions: questions.length,
        onSelectDoor: handleChooseDoor,
        onDoorApproach: setNearDoorIndex,
        onXrSupportChange: setXrSupported,
        onVrSessionChange: setVrActive,
      });
      controllerRef.current = controller;

      return () => {
        controllerRef.current = null;
        controller.dispose();
      };
    } catch {
      queueMicrotask(() => setWebglError(true));
      return undefined;
    }
    // Intentionally mount scene once per loaded school/menu/level; subsequent questions use setQuestion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.school.name, data?.menu?.date, activeLevel]);

  // Desktop keyboard shortcuts: 1/2/3 choose doors A/B/C, R resets position
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "1") handleChooseDoor(0);
      else if (event.key === "2") handleChooseDoor(1);
      else if (event.key === "3") handleChooseDoor(2);
      else if (event.key === "r" || event.key === "R") controllerRef.current?.resetPosition();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleChooseDoor]);

  const handleMove = useCallback((vector: MoveVector) => {
    controllerRef.current?.setMoveInput(vector);
  }, []);

  const handlePlayAgain = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
    }
    const firstQ = questions[0];
    setCurrentIdx(0);
    setSolvedCount(0);
    setQuizFinished(false);
    setIsTransitioning(false);
    setFeedback(null);
    if (firstQ) {
      controllerRef.current?.setQuestion(firstQ, 1, questions.length);
      controllerRef.current?.resetPosition();
    }
  };

  if (todayQuery.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
        <div role="status" className="clay-card max-w-md space-y-2 p-6 text-center">
          <p className="font-display text-xl font-bold">Menyiapkan Kuis Kelas 3D…</p>
          <p className="text-sm text-muted-foreground">
            Menyusun pertanyaan papan tulis dan 3 pintu jawaban hari ini.
          </p>
        </div>
      </div>
    );
  }

  if (todayQuery.isError || !data?.menu || !activePortion || !currentQuestion) {
    const isNotFound = todayQuery.isError && todayQuery.error instanceof NotFoundError;
    return (
      <div className="min-h-screen bg-background px-4 py-12 text-foreground">
        <div className="mx-auto max-w-lg">
          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">
                {isNotFound
                  ? "Sekolah tidak ditemukan"
                  : todayQuery.isError
                    ? "Menu belum dapat dimuat"
                    : "Belum ada menu untuk Kuis Kelas 3D hari ini"}
              </CardTitle>
              <CardDescription>
                {todayQuery.isError
                  ? todayQuery.error.message
                  : "Kuis Kelas 3D memerlukan menu hari ini yang sudah terbit."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              {todayQuery.isError && !isNotFound && (
                <Button type="button" variant="primary" onClick={() => todayQuery.refetch()}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Coba lagi
                </Button>
              )}
              <Link
                to={slug ? `/s/${encodeURIComponent(slug)}/hari-ini` : "/"}
                className="clay-pill inline-flex min-h-11 items-center gap-2 rounded-md bg-card px-4 text-sm font-semibold text-foreground hover:bg-sky-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Kembali ke Menu
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 h-dvh w-screen overflow-hidden bg-background text-foreground">
      <HudConfettiBurst burstKey={celebrationKey} />
      {wrongEffectKey > 0 && (
        <div
          key={wrongEffectKey}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 border-4 border-destructive/55 bg-destructive/15"
        />
      )}

      {!webglError ? (
        <div
          ref={canvasHostRef}
          aria-label="Ruang kelas sekolah 3D Kuis 3 Pintu OmprengQ"
          className="h-full w-full"
        />
      ) : (
        <main className="mx-auto flex h-full max-w-3xl flex-col justify-center gap-4 overflow-y-auto px-4 py-20">
          <div className="clay-card space-y-2 p-5">
            <Badge variant="accent">Mode Kuis 2D (WebGL Nonaktif)</Badge>
            <h1 className="font-display text-xl font-bold sm:text-2xl">
              Pertanyaan {currentIdx + 1}/{questions.length}: {currentQuestion.prompt}
            </h1>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {DOOR_LAYOUT.map((door) => (
              <button
                key={door.id}
                type="button"
                disabled={quizFinished || isTransitioning}
                onClick={() => handleChooseDoor(door.index)}
                className="clay-card flex min-h-11 cursor-pointer flex-col items-start gap-2 p-4 text-left transition-colors duration-150 hover:bg-sky-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50"
              >
                <Badge variant="mint">Pintu {door.id}</Badge>
                <p className="text-sm font-bold text-foreground">
                  {currentQuestion.options[door.index]}
                </p>
              </button>
            ))}
          </div>
        </main>
      )}

      {/* Top-Left HUD: Back Navigation & School Name */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex max-w-[calc(100vw-11.5rem)] items-center gap-2 sm:top-4 sm:left-4">
        <Link
          to={`/s/${data.school.slug}/hari-ini`}
          className="clay-pill pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-md bg-card/95 px-3.5 text-sm font-semibold text-foreground backdrop-blur-sm transition-colors duration-150 hover:bg-sky-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Kembali</span>
        </Link>
        <span className="hidden truncate rounded-full border border-border bg-card/90 px-3 py-2 text-xs font-bold text-foreground shadow-sm backdrop-blur-sm sm:inline-block">
          {data.school.name}
        </span>
      </div>

      {/* Top-Right HUD: Question Progress, Reset Camera, Optional WebXR VR */}
      <div className="pointer-events-none absolute top-3 right-3 z-20 flex items-center gap-2 sm:top-4 sm:right-4">
        <Badge
          variant={quizFinished ? "mint" : "accent"}
          className="pointer-events-auto min-h-11 px-3 text-xs sm:text-sm"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {quizFinished ? `3/3 Selesai` : `Soal ${currentIdx + 1}/${questions.length}`}
        </Badge>

        {!webglError && (
          <button
            type="button"
            aria-label="Reset posisi kamera"
            onClick={() => controllerRef.current?.resetPosition()}
            className="clay-pill pointer-events-auto inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md bg-card/95 px-3 text-xs font-semibold text-foreground backdrop-blur-sm transition-colors duration-150 hover:bg-sky-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span className="ml-1.5 hidden md:inline">Reset</span>
          </button>
        )}

        {xrSupported && !webglError && (
          <button
            type="button"
            onClick={() => void controllerRef.current?.toggleVrSession()}
            className="clay-pill pointer-events-auto inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md bg-sky px-3.5 text-xs font-semibold text-sky-foreground transition-opacity duration-150 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50 sm:text-sm"
          >
            <Glasses className="h-4 w-4" aria-hidden="true" />
            <span>{vrActive ? "Keluar VR" : "Mode VR"}</span>
          </button>
        )}
      </div>

      {/* Top-Center Compact Chalkboard Question Strip + Feedback Banner */}
      {!quizFinished && (
        <div className="pointer-events-none absolute inset-x-3 top-16 z-20 mx-auto max-w-2xl space-y-2 sm:top-20">
          <div className="clay-card pointer-events-auto bg-card/92 px-4 py-3 backdrop-blur-sm">
            <p className="text-xs font-bold text-primary">
              Pertanyaan {currentIdx + 1} dari {questions.length} (Selesai {solvedCount}/3)
            </p>
            <p className="mt-0.5 font-display text-sm font-bold leading-snug text-foreground sm:text-lg">
              {currentQuestion.prompt}
            </p>
          </div>

          {feedback && (
            <div
              key={`${feedback.type}-${wrongEffectKey}-${celebrationKey}`}
              role="status"
              className={`pointer-events-auto flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-bold shadow-sm backdrop-blur-sm sm:text-sm ${feedback.type === "correct"
                ? "border-primary/40 bg-mint-soft/95 text-primary"
                : "wrong-shake border-coral/55 bg-coral-soft/95 text-foreground"
                }`}
            >
              {feedback.type === "correct" ? (
                <PartyPopper className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}
        </div>
      )}

      {/* Bottom-Left HUD: Mobile/Tablet Analog Joystick ONLY (hidden on lg desktop) */}
      {!webglError && !quizFinished && (
        <div className="pointer-events-auto absolute bottom-4 left-4 z-20 lg:hidden">
          <VirtualJoystick onMove={handleMove} />
        </div>
      )}

      {/* Bottom-Left HUD: Desktop Keyboard & Mouse Control Guide (hidden on mobile/tablet) */}
      {!webglError && !quizFinished && (
        <aside
          aria-label="Informasi kontrol desktop"
          className="clay-card pointer-events-auto absolute bottom-4 left-4 z-20 hidden max-w-sm items-start gap-3 bg-card/92 px-4 py-3 backdrop-blur-sm lg:flex"
        >
          <Keyboard className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="space-y-1 text-xs">
            <p className="font-bold text-foreground">Kontrol Desktop</p>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-muted-foreground">
              <li>
                <strong className="text-foreground">W A S D / Panah</strong>: Jalan
              </li>
              <li>
                <strong className="text-foreground">Geser Mouse</strong>: Menoleh
              </li>
              <li>
                <strong className="text-foreground">Klik / Tombol 1, 2, 3</strong>: Pilih Pintu
              </li>
              <li>
                <strong className="text-foreground">Tombol R</strong>: Reset Posisi
              </li>
            </ul>
          </div>
        </aside>
      )}

      {/* Bottom-Right HUD: Quick Answer Door Buttons (A, B, C) */}
      {!webglError && !quizFinished && (
        <nav
          aria-label="Pilih pintu jawaban"
          className="pointer-events-auto absolute right-3 bottom-4 z-20 flex max-w-[13.5rem] flex-col gap-1.5 rounded-xl border border-card/90 bg-card/90 p-2.5 shadow-[var(--shadow-clay-card)] backdrop-blur-sm sm:right-4 sm:max-w-xs"
        >
          <span className="px-1 text-[11px] font-bold text-muted-foreground">
            Pilih Pintu Jawaban
          </span>
          <div className="flex flex-col gap-1.5">
            {DOOR_LAYOUT.map((door) => {
              const isNear = nearDoorIndex === door.index;
              const optText = currentQuestion.options[door.index] ?? "";
              return (
                <button
                  key={door.id}
                  type="button"
                  disabled={isTransitioning}
                  onClick={() => handleChooseDoor(door.index)}
                  className={`inline-flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-1.5 text-left text-xs font-bold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50 ${isNear
                    ? "bg-sky text-sky-foreground"
                    : "bg-background text-foreground hover:bg-sky-soft/75"
                    }`}
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground">
                    {door.id}
                  </span>
                  <span className="line-clamp-2 flex-1">{optText}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Victory Overlay when all 3 questions are answered */}
      {quizFinished && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kuis kelas selesai"
          className="pointer-events-auto absolute inset-x-4 top-1/2 z-30 mx-auto max-w-md -translate-y-1/2"
        >
          <div className="clay-elevated space-y-4 p-6 text-center">
            <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-mint-soft text-primary">
              <Trophy className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <Badge variant="mint">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                3/3 Pintu Benar
              </Badge>
              <h2 className="font-display text-2xl font-bold text-foreground">
                Hore! Kuis Kelas Selesai!
              </h2>
              <p className="text-sm text-muted-foreground">
                Semua 3 pertanyaan gizi di papan tulis berhasil kamu jawab dengan benar dan kartu
                koleksi pangan baru sudah terbuka.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <Button type="button" variant="secondary" onClick={handlePlayAgain}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Main Lagi
              </Button>
              <Link
                to={`/s/${data.school.slug}/hari-ini`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[var(--shadow-clay-primary)] transition-opacity duration-150 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50"
              >
                Kembali ke Menu
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
