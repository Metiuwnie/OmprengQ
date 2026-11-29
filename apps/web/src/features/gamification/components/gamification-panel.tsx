import type { Level } from "@mbg/shared";
import {
  Apple,
  Award,
  CheckCircle2,
  Droplets,
  Flame,
  Gamepad2,
  Layers,
  Lock,
  Salad,
  Target,
  Trophy,
} from "lucide-react";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { CategoryIcon } from "@/features/public/components/category-icon";
import { useGamificationStore } from "@/stores/gamification";
import {
  computeBadges,
  computeStreak,
  type DailyMission,
  getDailyMissions,
  type QuizMenuItem,
} from "../lib/gamification-engine";

interface GamificationPanelProps {
  profileId: string;
  schoolSlug: string;
  menuDate: string;
  items: readonly QuizMenuItem[];
  level: Level;
}

type ActiveTab = "missions" | "cards";

const CONFETTI_PIECES = [
  { left: "12%", top: "48%", cx: "-56px", cy: "-96px", rot: "-140deg", color: "bg-primary" },
  { left: "20%", top: "44%", cx: "-32px", cy: "-115px", rot: "160deg", color: "bg-accent" },
  { left: "28%", top: "52%", cx: "-72px", cy: "-72px", rot: "-200deg", color: "bg-sky" },
  { left: "36%", top: "46%", cx: "-18px", cy: "-124px", rot: "120deg", color: "bg-coral" },
  { left: "44%", top: "50%", cx: "16px", cy: "-118px", rot: "-160deg", color: "bg-accent" },
  { left: "50%", top: "44%", cx: "0px", cy: "-132px", rot: "210deg", color: "bg-primary" },
  { left: "56%", top: "48%", cx: "28px", cy: "-110px", rot: "-130deg", color: "bg-sky" },
  { left: "64%", top: "52%", cx: "54px", cy: "-92px", rot: "175deg", color: "bg-coral" },
  { left: "72%", top: "46%", cx: "72px", cy: "-76px", rot: "-190deg", color: "bg-accent" },
  { left: "80%", top: "50%", cx: "44px", cy: "-118px", rot: "145deg", color: "bg-primary" },
  { left: "24%", top: "62%", cx: "-48px", cy: "-84px", rot: "190deg", color: "bg-coral" },
  { left: "38%", top: "64%", cx: "-22px", cy: "-102px", rot: "-155deg", color: "bg-sky" },
  { left: "62%", top: "62%", cx: "32px", cy: "-104px", rot: "165deg", color: "bg-primary" },
  { left: "76%", top: "64%", cx: "58px", cy: "-82px", rot: "-170deg", color: "bg-accent" },
  { left: "48%", top: "60%", cx: "-10px", cy: "-108px", rot: "135deg", color: "bg-sky" },
  { left: "54%", top: "60%", cx: "14px", cy: "-98px", rot: "-145deg", color: "bg-coral" },
] as const;

const MISSION_ICON_TONES: Record<DailyMission["iconKey"], string> = {
  veggie: "bg-mint-soft text-primary",
  water: "bg-sky-soft text-sky",
  home: "bg-coral-soft text-coral",
};

function ConfettiBurst({ burstKey }: { burstKey: number }) {
  if (burstKey === 0) return null;
  return (
    <div
      key={burstKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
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
            className={`confetti-piece absolute h-3 w-3 rounded-sm ${piece.color} shadow-sm`}
          />
        );
      })}
    </div>
  );
}

function MissionIcon({ iconKey }: { iconKey: DailyMission["iconKey"] }) {
  if (iconKey === "veggie") return <Salad className="h-4 w-4" aria-hidden="true" />;
  if (iconKey === "water") return <Droplets className="h-4 w-4" aria-hidden="true" />;
  return <Apple className="h-4 w-4" aria-hidden="true" />;
}

/** Clean, compact streak, 3D quiz score, daily missions & unlocked collection panel. */
export function GamificationPanel({
  profileId,
  schoolSlug,
  menuDate,
  items,
  level,
}: GamificationPanelProps) {
  const [tab, setTab] = useState<ActiveTab>("missions");
  const [celebrationKey, setCelebrationKey] = useState(0);

  const byProfile = useGamificationStore((s) => s.byProfile);
  const toggleMission = useGamificationStore((s) => s.toggleMission);

  useEffect(() => {
    if (celebrationKey === 0) return;
    const timer = window.setTimeout(() => {
      setCelebrationKey(0);
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [celebrationKey]);

  const progress = useMemo(
    () =>
      byProfile[profileId] ?? {
        completedDates: [],
        checkedMissionsByDate: {},
        completedQuizDates: [],
        quizCorrectByDate: {},
        unlockedCards: [],
      },
    [byProfile, profileId],
  );

  const missions = useMemo(() => getDailyMissions(items, level), [items, level]);
  const streak = useMemo(
    () => computeStreak(progress.completedDates, menuDate),
    [progress.completedDates, menuDate],
  );
  const badges = useMemo(() => computeBadges(progress, menuDate), [progress, menuDate]);

  const checkedMissions = progress.checkedMissionsByDate[menuDate] ?? [];
  const completedMissionCount = missions.filter((m) => checkedMissions.includes(m.id)).length;
  const missionPercent =
    missions.length > 0 ? Math.round((completedMissionCount / missions.length) * 100) : 0;

  const quizDoneToday = progress.completedQuizDates.includes(menuDate);
  const todayCorrect = quizDoneToday ? 3 : (progress.quizCorrectByDate?.[menuDate] ?? 0);

  const handleToggleMission = (missionId: string) => {
    const wasChecked = checkedMissions.includes(missionId);
    toggleMission(profileId, menuDate, missionId);
    if (!wasChecked && completedMissionCount + 1 === missions.length) {
      setCelebrationKey((k) => k + 1);
    }
  };

  return (
    <section
      aria-label="Progres streak, misi gizi, dan koleksi kartu"
      className="clay-card relative space-y-5 overflow-hidden bg-gradient-to-br from-card via-card to-sun-soft/35 p-4 sm:p-6"
    >
      <ConfettiBurst burstKey={celebrationKey} />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Badge variant="mint">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Tersimpan Lokal
          </Badge>
          <h2 className="text-xl font-bold text-foreground sm:text-2xl">
            Progres &amp; Misi Gizi
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Menu aktivitas gizi"
          className="clay-well grid w-full grid-cols-2 gap-1.5 p-1.5 sm:inline-grid sm:w-auto sm:min-w-[280px]"
        >
          {(
            [
              { id: "missions", label: "Misi Harian", Icon: Target },
              {
                id: "cards",
                label: `Koleksi (${progress.unlockedCards.length})`,
                Icon: Layers,
              },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(id)}
                className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md px-4 text-center text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50 sm:px-5 sm:text-sm ${
                  active
                    ? "bg-sky text-sky-foreground shadow-[var(--shadow-clay-sky)]"
                    : "text-foreground hover:bg-card/70"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Warm Pastel Stat Strip */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-3.5 rounded-xl bg-sun-soft p-4">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground shadow-xs">
            <Flame className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground">Streak Harian</p>
            <p className="font-display text-xl font-bold text-foreground tabular-nums sm:text-2xl">
              {streak} Hari
            </p>
          </div>
        </div>

        <div
          className={`flex items-center justify-between gap-3 rounded-xl p-4 ${
            todayCorrect >= 3 ? "bg-mint-soft" : "bg-sky-soft"
          }`}
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-xs ${
                todayCorrect >= 3
                  ? "bg-primary text-primary-foreground"
                  : "bg-sky text-sky-foreground"
              }`}
            >
              {todayCorrect >= 3 ? (
                <Trophy className="h-5 w-5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-muted-foreground">
                Kuis Benar Hari Ini
              </p>
              <p className="font-display text-xl font-bold text-foreground tabular-nums sm:text-2xl">
                {todayCorrect} / 3 Benar
              </p>
            </div>
          </div>
          {todayCorrect < 3 && (
            <Link
              to={`/s/${schoolSlug}/kelas-xr`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md bg-sky px-3.5 text-xs font-bold text-sky-foreground shadow-xs transition-opacity duration-150 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50"
            >
              <Gamepad2 className="h-4 w-4" aria-hidden="true" />
              <span>Main 3D</span>
            </Link>
          )}
        </div>
      </div>

      {tab === "missions" && (
        <div className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-foreground">Misi Hari Ini</span>
              <Badge variant={completedMissionCount === missions.length ? "mint" : "accent"}>
                {completedMissionCount}/{missions.length} Selesai
              </Badge>
            </div>
            <div
              role="progressbar"
              aria-valuenow={missionPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progres misi gizi hari ini"
              className="h-2 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-200 motion-reduce:transition-none"
                style={{ transform: `scaleX(${missionPercent / 100})` }}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {missions.map((mission) => {
              const checked = checkedMissions.includes(mission.id);
              return (
                <button
                  key={mission.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => handleToggleMission(mission.id)}
                  className={`flex min-h-11 cursor-pointer flex-col justify-between gap-3 rounded-xl p-4 text-left transition-[transform,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50 ${
                    checked
                      ? "bg-mint-soft"
                      : "bg-sky-soft/55 hover:bg-sky-soft"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${MISSION_ICON_TONES[mission.iconKey]}`}
                    >
                      <MissionIcon iconKey={mission.iconKey} />
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                        checked ? "text-primary" : "text-muted-foreground"
                      }`}
                    >
                      {checked && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                      {checked ? "Selesai" : "Belum"}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-bold text-foreground">{mission.label}</p>
                    <p className="text-xs text-muted-foreground">{mission.actionStep}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tab === "cards" && (
        <div className="space-y-5">
          {progress.unlockedCards.length === 0 ? (
            <div className="rounded-xl bg-sky-soft/55 p-5 text-center text-sm text-muted-foreground">
              Belum ada kartu pangan terbuka. Mainkan Kuis 3 Pintu di Kelas 3D untuk membuka kartu
              pertamamu!
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {progress.unlockedCards.map((card) => (
                <div
                  key={card.name}
                  className="flex items-start gap-3 rounded-xl bg-sky-soft/55 p-4"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground shadow-xs">
                    <CategoryIcon category={card.category} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-bold text-foreground">{card.name}</p>
                    <p className="text-xs text-muted-foreground">{card.fact}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2 border-t border-border/70 pt-4">
            <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground sm:text-sm">
              <Award className="h-4 w-4 text-primary" aria-hidden="true" />
              Lencana Pribadi
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {badges.map((badge) => (
                <div
                  key={badge.id}
                  className={`space-y-1 rounded-xl p-3.5 ${
                    badge.earned
                      ? "bg-sun-soft"
                      : "bg-secondary/60 opacity-70"
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-xs font-bold text-foreground sm:text-sm">
                    <Trophy
                      className={`h-4 w-4 shrink-0 ${
                        badge.earned ? "text-primary" : "text-muted-foreground"
                      }`}
                      aria-hidden="true"
                    />
                    {badge.title}
                  </p>
                  <p className="text-xs text-muted-foreground">{badge.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
