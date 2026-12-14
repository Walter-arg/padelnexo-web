"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, updateDoc, getDocs, collection, query as fsQuery, where, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useRouter, useParams } from "next/navigation";
import DashboardLayout from "@/components/DashboardLayout";
import {
  ChevronLeft, RefreshCw, Trash2, X, Save, Check, AlertCircle,
  Users, Trophy, MoreVertical, ArrowLeftRight, Search, Plus,
  Calendar, Clock, ChevronDown, ChevronUp,
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────
interface SetData { own: string; rival: string; }
interface MatchResult { winner: string; score: string; reason: string; sets: SetData[]; }
interface TeamData { id: string; label: string; players?: any[]; }
interface MatchData {
  id: string; order: number; timeSlot: string;
  scheduledAtMillis?: number; completedAtMillis?: number;
  suspendedAtMillis?: number; suspensionReason?: string;
  suspensionMode?: string; rescheduledDateMillis?: number;
  teamA: TeamData; teamB: TeamData;
  result: MatchResult;
  replacements?: Record<string, any>;
}
interface RoundData {
  id: string; number: number; title: string; scheduleLabel?: string;
  scheduledDateMillis?: number; completedAtMillis?: number;
  suspendedAtMillis?: number; suspensionReason?: string;
  suspensionMode?: string; rescheduledDateMillis?: number;
  byeLabels?: string[];
  matches: MatchData[];
}
interface FixtureData { generatedAtMillis: number; rounds: RoundData[]; }

// ── Algoritmo Round Robin ──────────────────────────────────────────────────
function normalizePlayerEntry(p: any): any {
  return {
    id: p?.id ?? `guest-${Date.now()}`,
    type: p?.type ?? "guest",
    linkedUserId: p?.linkedUserId ?? "",
    nombre: p?.nombre ?? "Jugador",
    apellido: p?.apellido ?? "",
    categoria: p?.categoria ?? "",
    sexo: p?.sexo ?? "",
    ciudad: p?.ciudad ?? "",
    foto: p?.foto ?? p?.avatarUrl ?? p?.fotoURL ?? p?.photoURL ?? "",
    ladoJuego: p?.ladoJuego ?? "ambos",
    pairNumber: p?.pairNumber ?? 0,
  };
}

function buildTeamLabelFromPlayers(players: any[]): string {
  return players.map(p => p?.nombre ?? "").filter(Boolean).join(" / ");
}

function normalizeTeam(t: any, idx: number): TeamData {
  return {
    id: t?.id ?? `team-${idx}`,
    label: t?.label ?? buildTeamLabelFromPlayers(t?.players ?? []),
    players: t?.players ?? [],
  };
}

function buildPairTeams(league: any): TeamData[] {
  const manualTeams: TeamData[] = Array.isArray(league?.fixtureConfig?.manualTeams)
    ? league.fixtureConfig.manualTeams.map((t: any, i: number) => normalizeTeam(t, i))
    : [];
  const players = (Array.isArray(league?.players) ? league.players : []).map(normalizePlayerEntry);
  const grouped: Record<number, any[]> = {};
  players.forEach((p: any) => {
    const pn = Number(p.pairNumber) || 0;
    if (pn > 0) { grouped[pn] = [...(grouped[pn] ?? []), p]; }
  });
  const groupedTeams: TeamData[] = Object.entries(grouped)
    .sort(([a], [b]) => Number(a) - Number(b))
    .filter(([, tp]) => tp.length >= 2)
    .map(([pn, tp]) => ({ id: `pair-team-${pn}`, label: buildTeamLabelFromPlayers(tp.slice(0, 2)), players: tp.slice(0, 2) }));

  if (Object.keys(grouped).length > 0) return groupedTeams;
  if (manualTeams.length) return manualTeams;

  const teams: TeamData[] = [];
  for (let i = 0; i + 1 < players.length; i += 2) {
    const tp = [players[i], players[i + 1]];
    teams.push({ id: `pair-team-${teams.length + 1}`, label: buildTeamLabelFromPlayers(tp), players: tp });
  }
  return teams;
}

function buildRoundRobinRounds(teams: TeamData[]): { matches: { teamA: TeamData; teamB: TeamData }[]; byeLabels: string[] }[] {
  if (!teams.length) return [];
  const byeTeam: TeamData = { id: "__bye__", label: "Libre" };
  const rot = teams.length % 2 === 0 ? [...teams] : [...teams, byeTeam];
  const rounds: any[] = [];
  for (let ri = 0; ri < rot.length - 1; ri++) {
    const matches: { teamA: TeamData; teamB: TeamData }[] = [];
    const byeLabels: string[] = [];
    for (let i = 0; i < rot.length / 2; i++) {
      const a = rot[i], b = rot[rot.length - 1 - i];
      if (a.id === "__bye__" || b.id === "__bye__") { byeLabels.push((a.id === "__bye__" ? b : a).label); continue; }
      matches.push({ teamA: a, teamB: b });
    }
    rounds.push({ matches, byeLabels });
    const fixed = rot[0], rotating = rot.slice(1);
    rotating.unshift(rotating.pop()!);
    rot.splice(0, rot.length, fixed, ...rotating);
  }
  return rounds;
}

function createRoundMatch(match: { teamA: TeamData; teamB: TeamData }, ri: number, mi: number, timeSlot = ""): MatchData {
  return {
    id: `round-${ri + 1}-match-${mi + 1}`,
    order: mi + 1,
    timeSlot,
    teamA: normalizeTeam(match.teamA, mi * 2),
    teamB: normalizeTeam(match.teamB, mi * 2 + 1),
    result: { winner: "", score: "", reason: "", sets: [] },
    replacements: {},
  };
}

type TeamSide = "teamA" | "teamB";
type FixtureSwapSelection = { roundId: string; matchId: string; side: TeamSide };

function isMatchCompleted(match: MatchData): boolean {
  return Boolean(match.result?.winner);
}

// ── Suspensión / reprogramación de fechas y partidos ────────────────────────
// Mismo modelo que la app (LeagueFixtureScreen.js): sin el scope "todas mis
// ligas de este dia", que acá queda acotado solo a esta liga.
const SUSPENSION_REASONS = [
  { value: "weather", label: "Inclemencia climática" },
  { value: "holiday", label: "Feriado" },
  { value: "technical", label: "Problema técnico" },
  { value: "other", label: "Otros motivos" },
];
const SUSPENSION_SCOPES = {
  LEAGUE_ROUND: "league_round",
  SELECTED_MATCHES: "selected_matches",
};

const TIME_VALUE_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
function isValidTimeValue(value = ""): boolean {
  return TIME_VALUE_REGEX.test(String(value ?? "").trim());
}

function normalizeDateStartMillis(value = 0): number {
  if (!value) return 0;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 0;
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function addDaysToDateMillis(value = 0, days = 0): number {
  if (!value) return 0;
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return normalizeDateStartMillis(date.getTime());
}

function combineDateAndTimeMillis(dateMillis = 0, timeSlot = ""): number {
  if (!dateMillis) return 0;
  const date = new Date(dateMillis);
  if (Number.isNaN(date.getTime())) return 0;
  const normalizedTime = isValidTimeValue(timeSlot) ? String(timeSlot).trim() : "19:00";
  const [hours, minutes] = normalizedTime.split(":").map(part => Number.parseInt(part, 10));
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}

function formatDayLabel(value = 0): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("es-AR", { weekday: "short" });
}

function formatShortDateLabel(value = 0): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}`;
}

function dateMillisToInputValue(value = 0): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Fecha efectiva del partido: la propia si fue reprogramado individualmente,
// si no la de la ronda (también reprogramable), si no la fecha base de la ronda.
function getMatchScheduleDateMillis(match: MatchData, round: RoundData): number {
  return match?.rescheduledDateMillis || round?.rescheduledDateMillis || round?.scheduledDateMillis || 0;
}

// A diferencia de la app, el fixture de la web nunca guarda una fecha de
// calendario por ronda (solo el horario suelto en timeSlot), asi que la
// mayoria de los partidos no tiene scheduledDateMillis/rescheduledDateMillis.
// Sin fecha, ordenamos por horario del dia; apenas un partido (o toda la
// fecha) se reprograma a un dia puntual, pasa a ordenarse por esa fecha+hora
// real, que al ser un timestamp siempre queda despues de los horarios sueltos.
function timeSlotToMinutes(timeSlot = ""): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(String(timeSlot ?? "").trim());
  if (!match) return Number.MAX_SAFE_INTEGER;
  return Number(match[1]) * 60 + Number(match[2]);
}

function getMatchScheduleSortValue(match: MatchData, round: RoundData): number {
  const dateMillis = getMatchScheduleDateMillis(match, round);
  if (!dateMillis) return timeSlotToMinutes(match?.timeSlot);
  return combineDateAndTimeMillis(dateMillis, match?.timeSlot);
}

function sortMatchesByTime(matches: MatchData[] = [], round: RoundData): MatchData[] {
  return [...matches]
    .map((match, index) => ({ match, index }))
    .sort((a, b) => {
      const diff = getMatchScheduleSortValue(a.match, round) - getMatchScheduleSortValue(b.match, round);
      return diff || a.index - b.index;
    })
    .map(({ match }, index) => ({ ...match, order: index + 1 }));
}

function getPendingMatchesForRound(round: RoundData | null | undefined): MatchData[] {
  return (round?.matches ?? []).filter(match => !isMatchCompleted(match));
}

function clearMatchSuspensionData(match: MatchData): MatchData {
  return { ...match, suspendedAtMillis: 0, suspensionReason: "", suspensionMode: "", rescheduledDateMillis: 0 };
}

function hasRoundSuspensionData(round: { suspensionMode?: string; suspendedAtMillis?: number; suspensionReason?: string; rescheduledDateMillis?: number; matches?: MatchData[] } | null | undefined): boolean {
  const matches = round?.matches ?? [];
  return Boolean(
    round?.suspensionMode || round?.suspendedAtMillis || round?.suspensionReason || round?.rescheduledDateMillis ||
    matches.some(match => match?.suspensionMode || match?.suspendedAtMillis || match?.suspensionReason || match?.rescheduledDateMillis)
  );
}

function clearRoundSuspensionData(round: RoundData): RoundData {
  return {
    ...round,
    suspendedAtMillis: 0,
    suspensionReason: "",
    suspensionMode: "",
    rescheduledDateMillis: 0,
    matches: (round.matches ?? []).map(clearMatchSuspensionData),
  };
}

function shouldClearWholeRoundSuspension(round: RoundData | null | undefined): boolean {
  const hasRoundLevelData = Boolean(
    round?.suspensionMode || round?.suspendedAtMillis || round?.suspensionReason || round?.rescheduledDateMillis
  );
  const suspendedMatchesCount = (round?.matches ?? []).filter(match => hasRoundSuspensionData({ matches: [match] })).length;
  return hasRoundLevelData || suspendedMatchesCount > 1;
}

function getRoundSuspensionReason(round: RoundData): string {
  const suspendedMatch = (round.matches ?? []).find(match => match?.suspensionReason);
  return round.suspensionReason || suspendedMatch?.suspensionReason || "other";
}

function buildSuspendedMatch(match: MatchData, reasonValue: string, rescheduledDateMillis = 0, suspensionMode = "next_week"): MatchData {
  return {
    ...match,
    scheduledAtMillis: rescheduledDateMillis
      ? combineDateAndTimeMillis(rescheduledDateMillis, match.timeSlot)
      : match.scheduledAtMillis,
    suspendedAtMillis: Date.now(),
    suspensionReason: reasonValue,
    suspensionMode,
    rescheduledDateMillis,
  };
}

function buildSuspendedRound(
  round: RoundData,
  matchIds: string[],
  reasonValue: string,
  rescheduledDateMillis = 0,
  suspensionMode = "next_week",
  markRound = false
): RoundData {
  const selectedIds = new Set(matchIds);
  const nextRescheduledDateMillis =
    rescheduledDateMillis || (suspensionMode === "next_week" ? addDaysToDateMillis(round.scheduledDateMillis, 7) : 0);
  const nextMatches = (round.matches ?? []).map(match => {
    const shouldSuspend = selectedIds.has(match.id) && !isMatchCompleted(match);
    return shouldSuspend
      ? buildSuspendedMatch(match, reasonValue, nextRescheduledDateMillis, suspensionMode)
      : match;
  });
  const suspendedCount = nextMatches.filter(
    match => match.suspensionMode === suspensionMode && match.suspensionReason === reasonValue
  ).length;

  return {
    ...round,
    ...(markRound && suspendedCount
      ? {
          suspendedAtMillis: Date.now(),
          suspensionReason: reasonValue,
          suspensionMode: "suspended",
          rescheduledDateMillis: nextRescheduledDateMillis,
        }
      : {}),
    matches: nextMatches,
  };
}

function shiftRoundScheduleByDays(round: RoundData, days = 7): RoundData {
  const nextScheduledDateMillis = addDaysToDateMillis(round.scheduledDateMillis, days);
  if (!nextScheduledDateMillis) return round;
  return {
    ...round,
    scheduledDateMillis: nextScheduledDateMillis,
    matches: (round.matches ?? []).map(match => ({
      ...match,
      scheduledAtMillis: combineDateAndTimeMillis(nextScheduledDateMillis, match.timeSlot),
    })),
  };
}

function shiftFutureRoundsAfter(rounds: RoundData[], roundId: string, days = 7): RoundData[] {
  const targetIndex = rounds.findIndex(round => round.id === roundId);
  if (targetIndex < 0) return rounds;
  return rounds.map((round, index) => (index > targetIndex ? shiftRoundScheduleByDays(round, days) : round));
}

function getDateAfterLastFixtureRound(rounds: RoundData[], fallbackMillis = 0): number {
  const dateMillisList = rounds.flatMap(round => [
    normalizeDateStartMillis(round?.scheduledDateMillis || 0),
    normalizeDateStartMillis(round?.rescheduledDateMillis || 0),
    ...(round?.matches ?? []).flatMap(match => [
      normalizeDateStartMillis(match?.scheduledAtMillis || 0),
      normalizeDateStartMillis(match?.rescheduledDateMillis || 0),
    ]),
  ]);
  const lastDateMillis = dateMillisList.reduce((currentMax, dateMillis) => (dateMillis > currentMax ? dateMillis : currentMax), 0);
  return addDaysToDateMillis(lastDateMillis || fallbackMillis, 7);
}

// Intercambia las parejas de dos partidos de la MISMA fecha (misma ronda).
// "selection"/"target" identifican partido + lado (teamA/teamB) a cambiar.
function buildFixtureWithSwappedTeams(
  fixture: FixtureData,
  roundId: string,
  selection: { matchId: string; side: TeamSide },
  target: { matchId: string; side: TeamSide }
): FixtureData {
  return {
    ...fixture,
    rounds: fixture.rounds.map(round => {
      if (round.id !== roundId) return round;
      const selectedMatch = round.matches.find(m => m.id === selection.matchId);
      const targetMatch = round.matches.find(m => m.id === target.matchId);
      if (!selectedMatch || !targetMatch) return round;
      const selectedTeam = selectedMatch[selection.side];
      const targetTeam = targetMatch[target.side];
      return {
        ...round,
        matches: round.matches.map(m => {
          if (m.id === selection.matchId) return { ...m, [selection.side]: targetTeam };
          if (m.id === target.matchId) return { ...m, [target.side]: selectedTeam };
          return m;
        }),
      };
    }),
  };
}

function rotateList<T>(arr: T[], by: number): T[] {
  if (!arr.length) return arr;
  const n = ((by % arr.length) + arr.length) % arr.length;
  return [...arr.slice(n), ...arr.slice(0, n)];
}

function generatePairFixture(league: any): FixtureData {
  const teams = buildPairTeams(league);
  const roundsCount = Number(league?.fixtureConfig?.roundsCount) || 6;
  const timeSlots: string[] = league?.scheduleConfig?.timeSlots ?? [];
  const baseRounds = buildRoundRobinRounds(teams);
  return {
    generatedAtMillis: Date.now(),
    rounds: Array.from({ length: roundsCount }, (_, ri) => {
      const base = baseRounds[ri % Math.max(baseRounds.length, 1)] ?? { matches: [], byeLabels: [] };
      return {
        id: `round-${ri + 1}`,
        number: ri + 1,
        title: `Fecha ${ri + 1}`,
        scheduleLabel: "",
        completedAtMillis: 0,
        suspendedAtMillis: 0,
        suspensionReason: "",
        suspensionMode: "",
        rescheduledDateMillis: 0,
        byeLabels: base.byeLabels,
        matches: base.matches.map((m, mi) => createRoundMatch(m, ri, mi, timeSlots[mi % timeSlots.length] ?? "")),
      };
    }),
  };
}

function splitIndividualPlayers(league: any, players: any[]): { drive: any[]; reves: any[] } {
  if (league?.individualSideMode === "libre") {
    const drive: any[] = []; const reves: any[] = [];
    players.forEach((p: any, i: number) => { (i % 2 === 0 ? drive : reves).push(p); });
    return { drive, reves };
  }
  return {
    drive: players.filter((p: any) => p.ladoJuego === "drive"),
    reves: players.filter((p: any) => p.ladoJuego === "reves"),
  };
}

function generateIndividualFixture(league: any): FixtureData {
  const players = (Array.isArray(league?.players) ? league.players : []).map(normalizePlayerEntry);
  const { drive, reves } = splitIndividualPlayers(league, players);
  const pairsCount = Math.min(drive.length, reves.length);
  const roundsCount = Number(league?.fixtureConfig?.roundsCount) || 6;
  const timeSlots: string[] = league?.scheduleConfig?.timeSlots ?? [];
  return {
    generatedAtMillis: Date.now(),
    rounds: Array.from({ length: roundsCount }, (_, ri) => {
      const rotatedReves = rotateList(reves, ri);
      const teams: TeamData[] = Array.from({ length: pairsCount }, (__, pi) => {
        const tp = [drive[pi], rotatedReves[pi]];
        return { id: `round-${ri + 1}-team-${pi + 1}`, label: buildTeamLabelFromPlayers(tp), players: tp };
      });
      const rotatedTeams = rotateList(teams, ri);
      const matches: MatchData[] = [];
      const byeLabels: string[] = [];
      for (let i = 0; i < rotatedTeams.length; i += 2) {
        const a = rotatedTeams[i], b = rotatedTeams[i + 1];
        if (!b) { byeLabels.push(a.label); continue; }
        matches.push(createRoundMatch({ teamA: a, teamB: b }, ri, matches.length, timeSlots[matches.length % timeSlots.length] ?? ""));
      }
      return { id: `round-${ri + 1}`, number: ri + 1, title: `Fecha ${ri + 1}`, scheduleLabel: "", completedAtMillis: 0, suspendedAtMillis: 0, suspensionReason: "", suspensionMode: "", rescheduledDateMillis: 0, byeLabels, matches };
    }),
  };
}

function validateFixture(league: any): { valid: boolean; message: string } {
  const players = Array.isArray(league?.players) ? league.players : [];
  if (!players.length) return { valid: false, message: "Primero debés cargar jugadores en la liga." };
  if (league?.teamType === "pair") {
    const grouped: Record<number, any[]> = {};
    players.map(normalizePlayerEntry).forEach((p: any) => {
      const pn = Number(p.pairNumber) || 0;
      if (pn > 0) grouped[pn] = [...(grouped[pn] ?? []), p];
    });
    if (Object.values(grouped).some((g: any[]) => g.length !== 2))
      return { valid: false, message: "Todas las parejas deben tener exactamente dos jugadores." };
    if (buildPairTeams(league).length < 2)
      return { valid: false, message: "Necesitás al menos dos parejas para generar el fixture." };
    return { valid: true, message: "" };
  }
  const { drive, reves } = splitIndividualPlayers(league, players.map(normalizePlayerEntry));
  if (drive.length < 2 || reves.length < 2)
    return {
      valid: false,
      message: league?.individualSideMode === "libre"
        ? "Necesitás al menos 4 jugadores para generar el fixture individual."
        : "Necesitás al menos dos Drive y dos Reves para el fixture individual.",
    };
  return { valid: true, message: "" };
}

function generateFixture(league: any): FixtureData {
  const v = validateFixture(league);
  if (!v.valid) throw new Error(v.message);
  return league?.teamType === "individual" ? generateIndividualFixture(league) : generatePairFixture(league);
}

// ── Round status ───────────────────────────────────────────────────────────
type RoundStatus = "played" | "suspended" | "reprogrammed" | "pending";

function getRoundStatus(round: RoundData): RoundStatus {
  const matches = round.matches ?? [];
  if (matches.length > 0 && matches.every(m => m.result?.winner && m.result.winner !== "")) return "played";
  if (round.suspendedAtMillis && round.suspendedAtMillis > 0) {
    return Date.now() - round.suspendedAtMillis < 86_400_000 ? "suspended" : "reprogrammed";
  }
  return "pending";
}

const STATUS_STYLES: Record<RoundStatus, { dot: string; text: string; label: string; headerBg: string }> = {
  played:       { dot: "bg-[#3A9A82]", text: "text-[#24725E]", label: "JUGADA",       headerBg: "bg-[#CDE9E3]" },
  pending:      { dot: "bg-[#7D8987]", text: "text-[#596563]", label: "PENDIENTE",     headerBg: "bg-[#CDE9E3]" },
  suspended:    { dot: "bg-[#C76464]", text: "text-[#994646]", label: "SUSPENDIDA",    headerBg: "bg-[#FFE8E8]" },
  reprogrammed: { dot: "bg-[#D68A2D]", text: "text-[#9A601C]", label: "REPROGRAMADA",  headerBg: "bg-[#FFF3E3]" },
};

// ── Replacement helpers ────────────────────────────────────────────────────
function hasReplacement(match: MatchData): boolean {
  return Object.keys(match.replacements ?? {}).length > 0;
}

function getReplacementDotColor(match: MatchData): string | null {
  const entries = Object.values(match.replacements ?? {});
  if (!entries.length) return null;
  const hasAssigned = entries.some((e: any) => e?.replacement);
  return hasAssigned ? "#2A9A6B" : "#E88319";
}

function playerReplacementKey(teamKey: string, player: any): string {
  if (player?.id) return `${teamKey}:${player.id}`;
  return `${teamKey}:guest-0-${player?.nombre ?? ""}-${player?.apellido ?? ""}`;
}

// ── Toast ──────────────────────────────────────────────────────────────────
function Toast({ msg, ok }: { msg: string; ok: boolean }) {
  return (
    <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[200] px-5 py-3 rounded-2xl shadow-xl text-white text-sm font-bold flex items-center gap-2 ${ok ? "bg-[#0B8457]" : "bg-[#D64545]"}`}>
      {ok ? <Check size={16} /> : <AlertCircle size={16} />}{msg}
    </div>
  );
}

// ── ResultModal ────────────────────────────────────────────────────────────
function ResultModal({ match, matchFormat, onClose, onSave }: { match: MatchData; matchFormat: string; onClose: () => void; onSave: (r: MatchResult) => void }) {
  const [winner, setWinner] = useState(match.result?.winner ?? "");
  const [sets, setSets] = useState<SetData[]>(
    match.result?.sets?.length ? match.result.sets : [{ own: "", rival: "" }, { own: "", rival: "" }, { own: "", rival: "" }]
  );
  const aLabel = match.teamA?.label ?? "Pareja A";
  const bLabel = match.teamB?.label ?? "Pareja B";
  const maxSets = matchFormat === "single_set" ? 1 : 3;

  function handleSave() {
    if (!winner) return;
    const useSets = winner === "walkover" ? [] : sets.slice(0, maxSets).filter(s => s.own !== "" || s.rival !== "");
    onSave({ winner, score: useSets.map(s => `${s.own}/${s.rival}`).join(" "), reason: winner === "walkover" ? "walkover" : "normal", sets: useSets });
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[22px] p-7 w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="text-center mb-1">
          <div className="text-[20px] font-black text-[#086847]">Resultado</div>
          <div className="text-[11px] text-[#5F7D72] mt-0.5">Seleccioná ganador y cargá los sets.</div>
        </div>
        <div className="flex flex-col gap-2 mt-4 mb-5">
          {[{ v: "teamA", l: aLabel }, { v: "teamB", l: bLabel }, { v: "walkover", l: "Walkover" }].map(opt => (
            <button key={opt.v} onClick={() => setWinner(opt.v)}
              className={`flex items-center gap-3 px-4 py-3 rounded-[14px] border text-sm font-black text-left transition-all ${winner === opt.v ? "bg-[#DDF6EF] border-[#89D9C4] text-[#176B5B]" : "bg-[#F7FAF8] border-[#CFE7DC] text-[#086847] hover:border-[#89D9C4]"}`}>
              <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 transition-colors ${winner === opt.v ? "bg-[#0B8457] border-[#0B8457]" : "border-[#CFE7DC]"}`} />
              {opt.l}
              {winner === opt.v && <span className="ml-auto text-[9px] font-black text-[#176B5B]">GANADOR</span>}
            </button>
          ))}
        </div>
        {winner && winner !== "walkover" && (
          <div className="mb-5">
            {Array.from({ length: maxSets }).map((_, i) => (
              <div key={i} className="flex items-center gap-2 mb-2">
                <span className="text-[11px] font-black text-[#086847] w-28 text-right">{i === 2 ? "3er set (opc.)" : `Set ${i + 1}`}</span>
                <div className="flex items-center gap-1 flex-1">
                  <input value={sets[i]?.own ?? ""} onChange={e => setSets(p => p.map((s, j) => j === i ? { ...s, own: e.target.value } : s))}
                    className="w-full text-center border border-[#CFE7DC] rounded-xl h-[42px] text-[16px] font-black text-[#173A2E] focus:outline-none focus:border-[#0B8457] bg-[#F7FAF8]"
                    placeholder="0" type="number" min="0" max="99" />
                  <span className="text-[#5F7D72] font-black">/</span>
                  <input value={sets[i]?.rival ?? ""} onChange={e => setSets(p => p.map((s, j) => j === i ? { ...s, rival: e.target.value } : s))}
                    className="w-full text-center border border-[#CFE7DC] rounded-xl h-[42px] text-[16px] font-black text-[#173A2E] focus:outline-none focus:border-[#0B8457] bg-[#F7FAF8]"
                    placeholder="0" type="number" min="0" max="99" />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#173A2E]">Cancelar</button>
          <button onClick={handleSave} disabled={!winner}
            className="flex-1 py-3 rounded-xl bg-[#0B8457] text-white text-sm font-black disabled:opacity-40 flex items-center justify-center gap-2">
            <Save size={15} />Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

// ── SuspensionModal ────────────────────────────────────────────────────────
// Mismo flujo que la app: pantalla inicial (configurar / retomar / quitar),
// luego scope → (si son partidos puntuales) selección de partidos → motivo →
// cuándo se juega. `initialScope`/`initialMatchIds` permiten abrir directo en
// el paso de partido puntual desde el menú de un partido individual.
function SuspensionModal({ round, allRounds, initialScope, initialMatchIds, initialRetaking = false, onClose, onApply }: {
  round: RoundData;
  allRounds: RoundData[];
  initialScope?: string;
  initialMatchIds?: string[];
  initialRetaking?: boolean;
  onClose: () => void;
  onApply: (data: any) => void;
}) {
  const pendingMatches = getPendingMatchesForRound(round);
  const roundHasSuspension = hasRoundSuspensionData(round);

  const [flowStarted, setFlowStarted] = useState(Boolean(initialScope) || initialRetaking);
  const [retaking, setRetaking] = useState(initialRetaking);
  const [scope, setScope] = useState<string>(initialScope ?? SUSPENSION_SCOPES.LEAGUE_ROUND);
  const [selectedMatchIds, setSelectedMatchIds] = useState<string[]>(
    initialMatchIds ?? pendingMatches.map(match => match.id)
  );
  const [reason, setReason] = useState<string>(initialRetaking ? getRoundSuspensionReason(round) : "");
  const [manualDate, setManualDate] = useState("");

  function selectScope(nextScope: string) {
    setScope(nextScope);
    setReason("");
    setSelectedMatchIds(nextScope === SUSPENSION_SCOPES.SELECTED_MATCHES ? [] : pendingMatches.map(match => match.id));
  }

  function toggleMatch(matchId: string) {
    setSelectedMatchIds(current =>
      current.includes(matchId) ? current.filter(id => id !== matchId) : [...current, matchId]
    );
  }

  function retake() {
    setRetaking(true);
    setFlowStarted(true);
    setScope(SUSPENSION_SCOPES.LEAGUE_ROUND);
    setSelectedMatchIds(pendingMatches.map(match => match.id));
    setReason(getRoundSuspensionReason(round));
  }

  const canChooseReason = Boolean(scope) && (scope !== SUSPENSION_SCOPES.SELECTED_MATCHES || selectedMatchIds.length > 0);
  const canApply = Boolean(reason) && canChooseReason;

  function apply(mode: string, rescheduledDateMillis = 0) {
    const matchIds = scope === SUSPENSION_SCOPES.SELECTED_MATCHES ? selectedMatchIds : pendingMatches.map(match => match.id);
    if (!matchIds.length || !canApply) return;
    onApply({ scope, matchIds, reason, mode, rescheduledDateMillis, markRound: scope === SUSPENSION_SCOPES.LEAGUE_ROUND });
  }

  if (!flowStarted) {
    return (
      <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={onClose}>
        <div className="bg-white rounded-[22px] p-6 w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-black text-[#086847] text-lg">{round.title ?? `Fecha ${round.number}`}</h3>
            <button onClick={onClose}><X size={18} className="text-[#5F7D72]" /></button>
          </div>
          <div className="flex flex-col gap-2">
            <button onClick={() => setFlowStarted(true)} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#FFF3E3] border border-[#E8C58E] text-sm font-black text-[#8A5A2B] text-left">
              <AlertCircle size={16} className="flex-shrink-0 text-[#D68A2D]" />Suspender o reprogramar
            </button>
            {roundHasSuspension && (
              <button onClick={retake} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#176B5B] text-left">
                <Check size={16} className="flex-shrink-0" />Retomar fecha suspendida
              </button>
            )}
            {roundHasSuspension && (
              <button onClick={() => onApply({ remove: true })} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#FFF1F1] border border-[#F2C4C4] text-sm font-black text-[#D64545] text-left">
                <X size={16} className="flex-shrink-0" />Quitar suspensión
              </button>
            )}
            <button onClick={onClose} className="px-4 py-3 rounded-xl bg-[#F7FAF8] border border-[#CFE7DC] text-sm font-bold text-[#5F7D72] text-center">Cancelar</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[22px] p-6 w-full max-w-sm shadow-2xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-black text-[#086847] text-base">{retaking ? "Retomar fecha suspendida" : "Suspender o reprogramar"}</h3>
          <button onClick={onClose}><X size={18} className="text-[#5F7D72]" /></button>
        </div>

        {retaking ? (
          <p className="text-xs text-[#5F7D72] mb-4 mt-2">La fecha ya está suspendida. Definí ahora cuándo se va a retomar.</p>
        ) : (
          <>
            <p className="text-xs text-[#5F7D72] mb-4 mt-2">
              Completá los pasos para definir qué partidos se suspenden y cuándo se jugarán. Los partidos con resultado cargado no se modifican.
            </p>

            <div className="mb-4">
              <div className="text-[11px] font-black text-[#5F7D72] mb-2">1. ¿Qué suspender?</div>
              <div className="flex flex-col gap-2">
                <button onClick={() => selectScope(SUSPENSION_SCOPES.LEAGUE_ROUND)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-black text-left transition-all ${scope === SUSPENSION_SCOPES.LEAGUE_ROUND ? "bg-[#DDF6EF] border-[#89D9C4] text-[#176B5B]" : "bg-[#F7FAF8] border-[#CFE7DC] text-[#086847]"}`}>
                  <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${scope === SUSPENSION_SCOPES.LEAGUE_ROUND ? "bg-[#0B8457] border-[#0B8457]" : "border-[#CFE7DC]"}`} />
                  Esta fecha completa
                </button>
                <button onClick={() => selectScope(SUSPENSION_SCOPES.SELECTED_MATCHES)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-black text-left transition-all ${scope === SUSPENSION_SCOPES.SELECTED_MATCHES ? "bg-[#DDF6EF] border-[#89D9C4] text-[#176B5B]" : "bg-[#F7FAF8] border-[#CFE7DC] text-[#086847]"}`}>
                  <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${scope === SUSPENSION_SCOPES.SELECTED_MATCHES ? "bg-[#0B8457] border-[#0B8457]" : "border-[#CFE7DC]"}`} />
                  Elegir partidos puntuales
                </button>
              </div>
            </div>

            {scope === SUSPENSION_SCOPES.SELECTED_MATCHES && (
              <div className="mb-4">
                <div className="text-[11px] font-black text-[#5F7D72] mb-2">Partidos pendientes</div>
                {pendingMatches.length ? (
                  <div className="flex flex-col gap-2">
                    {pendingMatches.map((match, index) => {
                      const isSelected = selectedMatchIds.includes(match.id);
                      return (
                        <button key={match.id} onClick={() => toggleMatch(match.id)}
                          className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border text-sm font-black text-left transition-all ${isSelected ? "bg-[#DDF6EF] border-[#89D9C4] text-[#176B5B]" : "bg-[#F7FAF8] border-[#CFE7DC] text-[#086847]"}`}>
                          <div className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center ${isSelected ? "bg-[#0B8457] border-[#0B8457]" : "border-[#CFE7DC]"}`}>
                            {isSelected && <Check size={11} className="text-white" />}
                          </div>
                          Partido {index + 1} · {match.teamA.label} vs {match.teamB.label}{match.timeSlot ? ` · ${match.timeSlot}` : ""}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#5F7D72] italic">No quedan partidos pendientes para suspender.</p>
                )}
              </div>
            )}

            {canChooseReason && (
              <div className="mb-4">
                <div className="text-[11px] font-black text-[#5F7D72] mb-2">2. Motivo</div>
                <div className="flex flex-col gap-2">
                  {SUSPENSION_REASONS.map(r => (
                    <button key={r.value} onClick={() => setReason(r.value)}
                      className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border text-sm font-black text-left transition-all ${reason === r.value ? "bg-[#DDF6EF] border-[#89D9C4] text-[#176B5B]" : "bg-[#F7FAF8] border-[#CFE7DC] text-[#086847]"}`}>
                      <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${reason === r.value ? "bg-[#0B8457] border-[#0B8457]" : "border-[#CFE7DC]"}`} />
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {reason && (
          <div>
            <div className="text-[11px] font-black text-[#5F7D72] mb-2">{retaking ? "¿Cuándo se retoma?" : "3. ¿Cuándo se jugarán?"}</div>
            <div className="flex flex-col gap-2">
              <button disabled={!canApply} onClick={() => apply("next_week", 0)}
                className="flex items-center gap-3 px-4 py-3 rounded-xl border border-[#CFE7DC] bg-[#F7FAF8] text-left disabled:opacity-40 hover:bg-[#ECF8F2] transition-colors">
                <Calendar size={16} className="text-[#176B5B] flex-shrink-0" />
                <div>
                  <div className="text-sm font-black text-[#173A2E]">Próxima semana</div>
                  <div className="text-[11px] text-[#5F7D72]">Se mantiene el mismo orden y se corre a la semana siguiente.</div>
                </div>
              </button>
              <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-[#CFE7DC] bg-[#F7FAF8]">
                <Clock size={16} className="text-[#176B5B] flex-shrink-0" />
                <div className="flex-1">
                  <div className="text-sm font-black text-[#173A2E] mb-1">Elegir fecha</div>
                  <input type="date" value={manualDate} onChange={e => setManualDate(e.target.value)}
                    className="text-sm bg-white border border-[#CFE7DC] rounded-lg px-2 py-1 w-full" />
                </div>
                <button disabled={!canApply || !manualDate}
                  onClick={() => apply("manual", normalizeDateStartMillis(new Date(`${manualDate}T00:00:00`).getTime()))}
                  className="px-3 py-1.5 rounded-lg bg-[#0B8457] text-white text-xs font-black disabled:opacity-40">
                  OK
                </button>
              </div>
              <button disabled={!canApply} onClick={() => apply("after_last", getDateAfterLastFixtureRound(allRounds, round.scheduledDateMillis))}
                className="flex items-center gap-3 px-4 py-3 rounded-xl border border-[#CFE7DC] bg-[#F7FAF8] text-left disabled:opacity-40 hover:bg-[#ECF8F2] transition-colors">
                <Trophy size={16} className="text-[#176B5B] flex-shrink-0" />
                <div>
                  <div className="text-sm font-black text-[#173A2E]">Después de la última fecha</div>
                  <div className="text-[11px] text-[#5F7D72]">La fecha queda al final del fixture.</div>
                </div>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── MatchOptionsMenu ───────────────────────────────────────────────────────
// Menú del "..." de cada partido: reemplazos + las acciones de suspensión
// puntual (equivalente a "Opciones del partido" en la app).
function MatchOptionsMenu({ round, match, onClose, onReplacements, onReschedule, onRetake, onClearSuspension }: {
  round: RoundData;
  match: MatchData;
  onClose: () => void;
  onReplacements: () => void;
  onReschedule: () => void;
  onRetake: () => void;
  onClearSuspension: () => void;
}) {
  const canReschedule = !isMatchCompleted(match);
  const hasMatchSuspension = hasRoundSuspensionData({ matches: [match] });
  const wholeRoundClear = shouldClearWholeRoundSuspension(round);
  const canClear = hasMatchSuspension || wholeRoundClear;

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[22px] p-6 w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-black text-[#086847] text-base">Opciones del partido</h3>
          <button onClick={onClose}><X size={18} className="text-[#5F7D72]" /></button>
        </div>
        <div className="flex flex-col gap-2">
          <button onClick={onReplacements} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#F7FAF8] border border-[#CFE7DC] text-sm font-black text-[#086847] text-left">
            <ArrowLeftRight size={16} className="flex-shrink-0 text-[#1F6D69]" />Reemplazos
          </button>
          {round.suspensionMode && (
            <button onClick={onRetake} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#176B5B] text-left">
              <Check size={16} className="flex-shrink-0" />Retomar fecha suspendida
            </button>
          )}
          {canReschedule && (
            <button onClick={onReschedule} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#FFF3E3] border border-[#E8C58E] text-sm font-black text-[#8A5A2B] text-left">
              <AlertCircle size={16} className="flex-shrink-0 text-[#D68A2D]" />Reprogramar partido puntual
            </button>
          )}
          {canClear && (
            <button onClick={onClearSuspension} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#FFF1F1] border border-[#F2C4C4] text-sm font-black text-[#D64545] text-left">
              <X size={16} className="flex-shrink-0" />{wholeRoundClear ? "Quitar suspensión de la fecha" : "Quitar suspensión del partido"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── MatchDayModal ──────────────────────────────────────────────────────────
// Asignacion directa del dia de un partido (sin pasar por el flujo de
// suspension): para cuando el fixture se generó sin horarios y el
// organizador va completando dia y hora partido por partido.
function MatchDayModal({ match, dayOptions, currentDateMillis, onClose, onSelect }: {
  match: MatchData;
  dayOptions: { dateMillis: number; label: string }[];
  currentDateMillis: number;
  onClose: () => void;
  onSelect: (dateMillis: number) => void;
}) {
  const [manualDate, setManualDate] = useState(dateMillisToInputValue(currentDateMillis));

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[22px] p-6 w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-black text-[#086847] text-base">Seleccionar día</h3>
          <button onClick={onClose}><X size={18} className="text-[#5F7D72]" /></button>
        </div>
        <p className="text-xs text-[#5F7D72] mb-4">{match.teamA.label} vs {match.teamB.label}</p>

        {dayOptions.length > 0 && (
          <div className="flex flex-col gap-2 mb-4">
            {dayOptions.map(day => (
              <button key={day.dateMillis} onClick={() => onSelect(day.dateMillis)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-black text-left capitalize transition-all ${day.dateMillis === currentDateMillis ? "bg-[#DDF6EF] border-[#89D9C4] text-[#176B5B]" : "bg-[#F7FAF8] border-[#CFE7DC] text-[#086847]"}`}>
                <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${day.dateMillis === currentDateMillis ? "bg-[#0B8457] border-[#0B8457]" : "border-[#CFE7DC]"}`} />
                {day.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-[#CFE7DC] bg-[#F7FAF8]">
          <Calendar size={16} className="text-[#176B5B] flex-shrink-0" />
          <div className="flex-1">
            <div className="text-sm font-black text-[#173A2E] mb-1">Elegir otra fecha</div>
            <input type="date" value={manualDate} onChange={e => setManualDate(e.target.value)}
              className="text-sm bg-white border border-[#CFE7DC] rounded-lg px-2 py-1 w-full" />
          </div>
          <button disabled={!manualDate} onClick={() => onSelect(normalizeDateStartMillis(new Date(`${manualDate}T00:00:00`).getTime()))}
            className="px-3 py-1.5 rounded-lg bg-[#0B8457] text-white text-xs font-black disabled:opacity-40">
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

// ── MatchTimeModal ─────────────────────────────────────────────────────────
function MatchTimeModal({ match, onClose, onSelect }: {
  match: MatchData;
  onClose: () => void;
  onSelect: (timeSlot: string) => void;
}) {
  const [time, setTime] = useState(isValidTimeValue(match.timeSlot) ? match.timeSlot : "");

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[22px] p-6 w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-black text-[#086847] text-base">Seleccionar hora</h3>
          <button onClick={onClose}><X size={18} className="text-[#5F7D72]" /></button>
        </div>
        <p className="text-xs text-[#5F7D72] mb-4">{match.teamA.label} vs {match.teamB.label}</p>

        <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-[#CFE7DC] bg-[#F7FAF8] mb-5">
          <Clock size={16} className="text-[#176B5B] flex-shrink-0" />
          <input type="time" value={time} onChange={e => setTime(e.target.value)} autoFocus
            className="flex-1 text-sm bg-white border border-[#CFE7DC] rounded-lg px-2 py-1" />
        </div>

        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#173A2E]">Cancelar</button>
          <button disabled={!time} onClick={() => onSelect(time)}
            className="flex-1 py-3 rounded-xl bg-[#0B8457] text-white text-sm font-black disabled:opacity-40">
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

// ── ReplacementModal ───────────────────────────────────────────────────────
function ReplacementModal({ match, registeredPlayers, onClose, onSave }: {
  match: MatchData; registeredPlayers: any[];
  onClose: () => void;
  onSave: (replacements: Record<string, any>) => void;
}) {
  const [query, setQuery] = useState("");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, any>>(() => ({ ...(match.replacements ?? {}) }));

  const filtered = useMemo(() => {
    const q = query.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
    if (!q) return registeredPlayers.slice(0, 10);
    return registeredPlayers.filter(p => {
      const full = `${p.nombre ?? ""} ${p.apellido ?? ""}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      return full.includes(q);
    }).slice(0, 10);
  }, [query, registeredPlayers]);

  const allPlayers = [
    ...((match.teamA?.players ?? []).map((p: any) => ({ ...p, teamKey: "teamA" }))),
    ...((match.teamB?.players ?? []).map((p: any) => ({ ...p, teamKey: "teamB" }))),
  ];

  function requestReplacement(player: any) {
    const key = playerReplacementKey(player.teamKey, player);
    setDraft(d => ({
      ...d, [key]: {
        requested: true,
        titular: { id: player.id, nombre: player.nombre, apellido: player.apellido },
        replacement: draft[key]?.replacement ?? null,
        requestedAtMillis: Date.now(),
      }
    }));
  }

  function assignReplacement(repPlayer: any) {
    if (!pendingKey) return;
    const titular = allPlayers.find(p => playerReplacementKey(p.teamKey, p) === pendingKey);
    setDraft(d => ({
      ...d, [pendingKey]: {
        ...(d[pendingKey] ?? {}),
        requested: true,
        titular: titular ? { id: titular.id, nombre: titular.nombre, apellido: titular.apellido } : {},
        replacement: { id: repPlayer.id, linkedUserId: repPlayer.linkedUserId ?? repPlayer.id, nombre: repPlayer.nombre, apellido: repPlayer.apellido },
      }
    }));
    setPendingKey(null);
    setQuery("");
  }

  function removeReplacement(key: string) {
    setDraft(d => { const next = { ...d }; delete next[key]; return next; });
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-t-[28px] sm:rounded-[22px] pt-5 pb-6 px-5 w-full max-w-md shadow-2xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-black text-[#086847] text-base">Reemplazos · {match.teamA.label} vs {match.teamB.label}</h3>
          <button onClick={onClose}><X size={18} className="text-[#5F7D72]" /></button>
        </div>

        {allPlayers.map((player, idx) => {
          const key = playerReplacementKey(player.teamKey, player);
          const entry = draft[key];
          const isPending = entry?.requested && !entry?.replacement;
          const isAssigned = entry?.requested && entry?.replacement;

          return (
            <div key={idx} className="mb-3 bg-[#F7FAF8] border border-[#CFE7DC] rounded-xl px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-black text-[#173A2E]">{player.nombre} {player.apellido ?? ""}</div>
                  <div className="text-[11px] text-[#5F7D72]">{player.teamKey === "teamA" ? match.teamA.label : match.teamB.label}</div>
                </div>
                <div className="flex items-center gap-1.5 text-[9px] font-black">
                  {isPending && <span className="text-[#D47713]">PENDIENTE</span>}
                  {isAssigned && <span className="text-[#24725E]">ASIGNADO</span>}
                </div>
              </div>
              {isAssigned && (
                <div className="mt-1.5 text-[11px] text-[#5F7D72]">
                  Reemplazante: <span className="font-black text-[#247653]">{entry.replacement.nombre} {entry.replacement.apellido ?? ""}</span>
                </div>
              )}
              <div className="flex gap-1.5 mt-2">
                {!entry && (
                  <button onClick={() => requestReplacement(player)}
                    className="text-[11px] font-black px-3 py-1.5 rounded-lg bg-[#FFF3E3] border border-[#E8C58E] text-[#8A5A2B]">
                    Solicitar reemplazo
                  </button>
                )}
                {isPending && (
                  <button onClick={() => { setPendingKey(key); setQuery(""); }}
                    className="text-[11px] font-black px-3 py-1.5 rounded-lg bg-[#DDF6EF] border border-[#89D9C4] text-[#176B5B]">
                    Asignar reemplazante
                  </button>
                )}
                {entry && (
                  <button onClick={() => removeReplacement(key)}
                    className="text-[11px] font-black px-3 py-1.5 rounded-lg bg-[#FFF1F1] border border-[#F2C4C4] text-[#D64545]">
                    Cancelar
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {pendingKey && (
          <div className="mt-3">
            <p className="text-xs font-bold text-[#086847] mb-2">Buscar reemplazante</p>
            <div className="flex items-center gap-2 bg-[#F7FAF8] border border-[#CFE7DC] rounded-xl px-3 py-2 mb-2">
              <Search size={14} className="text-[#5F7D72] flex-shrink-0" />
              <input value={query} onChange={e => setQuery(e.target.value)}
                className="flex-1 text-sm bg-transparent outline-none text-[#173A2E] placeholder-[#5F7D72]"
                placeholder="Nombre del reemplazante..." autoFocus />
            </div>
            <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
              {filtered.map((rp, i) => (
                <button key={i} onClick={() => assignReplacement(rp)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-[#CFE7DC] text-left hover:bg-[#DDF6EF] hover:border-[#89D9C4] transition-colors">
                  {(rp.foto || rp.avatarUrl || rp.fotoURL || rp.photoURL)
                    ? <img src={rp.foto || rp.avatarUrl || rp.fotoURL || rp.photoURL} className="w-7 h-7 rounded-full object-cover flex-shrink-0" alt="" />
                    : <div className="w-7 h-7 rounded-full bg-[#E5E7EB] flex items-center justify-center flex-shrink-0 text-[10px] font-black text-[#9CA3AF]">{(rp.nombre ?? "?")[0]}</div>
                  }
                  <div>
                    <div className="text-sm font-black text-[#173A2E]">{rp.nombre} {rp.apellido ?? ""}</div>
                    {rp.categoria && <div className="text-[10px] text-[#5F7D72]">{rp.categoria}</div>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex gap-3 mt-5">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#173A2E]">Cancelar</button>
          <button onClick={() => onSave(draft)} className="flex-1 py-3 rounded-xl bg-[#0B8457] text-white text-sm font-black flex items-center justify-center gap-2">
            <Save size={15} />Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

// ── GenerateModal ──────────────────────────────────────────────────────────
function GenerateModal({ league, onClose, onGenerate }: { league: any; onClose: () => void; onGenerate: (f: FixtureData) => void }) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const validation = useMemo(() => validateFixture(league), [league]);

  async function handleGenerate() {
    setError("");
    setGenerating(true);
    try {
      const fixture = generateFixture(league);
      onGenerate(fixture);
    } catch (e: any) {
      setError(e?.message ?? "Error al generar.");
    }
    setGenerating(false);
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[22px] p-7 w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-black text-[#086847] text-lg">Generar fixture</h3>
          <button onClick={onClose}><X size={18} className="text-[#5F7D72]" /></button>
        </div>
        {!validation.valid && (
          <div className="bg-[#FFF1F1] border border-[#F2CACA] rounded-xl px-4 py-3 mb-4 text-sm text-[#8C2D2D] font-semibold">
            {validation.message}
          </div>
        )}
        {error && (
          <div className="bg-[#FFF1F1] border border-[#F2CACA] rounded-xl px-4 py-3 mb-4 text-sm text-[#8C2D2D] font-semibold">
            {error}
          </div>
        )}
        {validation.valid && (
          <div className="bg-[#EEF9F1] border border-[#CFE7DC] rounded-xl px-4 py-3 mb-4 text-sm text-[#086847] font-semibold">
            Se generarán <strong>{league?.fixtureConfig?.roundsCount ?? 6}</strong> fechas con el algoritmo{" "}
            {league?.teamType !== "individual" ? "Round Robin (parejas" : league?.individualSideMode === "libre" ? "Individual (posición libre)" : "Individual (Drive/Reves)"}.
          </div>
        )}
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#173A2E]">Cancelar</button>
          <button onClick={handleGenerate} disabled={!validation.valid || generating}
            className="flex-1 py-3 rounded-xl bg-[#0B8457] text-white text-sm font-black disabled:opacity-40 flex items-center justify-center gap-2">
            {generating ? <RefreshCw size={15} className="animate-spin" /> : <Trophy size={15} />}
            {generating ? "Generando..." : "Generar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── MatchRow ───────────────────────────────────────────────────────────────
function MatchRow({ match, roundStatus, canEdit, scheduleDateMillis, onResultClick, onActionsClick, onDayClick, onTimeClick, editFixtureMode, selectedSide, onTeamTap }: {
  match: MatchData;
  roundStatus: RoundStatus;
  canEdit: boolean;
  scheduleDateMillis?: number;
  onResultClick: () => void;
  onActionsClick: () => void;
  onDayClick: () => void;
  onTimeClick: () => void;
  editFixtureMode?: boolean;
  selectedSide?: TeamSide | null;
  onTeamTap?: (side: TeamSide) => void;
}) {
  const res = match.result;
  const hasRes = !!res?.winner && res.winner !== "";
  const aWon = res?.winner === "teamA";
  const bWon = res?.winner === "teamB";
  const isWO = res?.reason === "walkover";
  const dotColor = getReplacementDotColor(match);

  function renderTeamPlayers(team: TeamData, teamKey: "teamA" | "teamB") {
    const players = team.players ?? [];
    if (!players.length) return <span className="text-[9px] font-black text-[#173A2E]">{team.label}</span>;
    const isWinner = (teamKey === "teamA" && aWon) || (teamKey === "teamB" && bWon);
    return (
      <div className="flex flex-col gap-0.5">
        {players.map((p: any, pi: number) => {
          const repKey = playerReplacementKey(teamKey, p);
          const repEntry = (match.replacements ?? {})[repKey];
          const isPending = repEntry?.requested && !repEntry?.replacement;
          const isAssigned = repEntry?.requested && repEntry?.replacement;
          return (
            <div key={pi} className="flex items-center gap-0.5">
              {isWinner && pi === 0 && <span className="text-[10px] text-[#36D66B] mr-0.5">👍</span>}
              {!isWinner && <span className="w-3.5 flex-shrink-0" />}
              <div className="flex flex-col">
                <span className={`text-[9px] font-black leading-tight ${isPending ? "text-[#A85B0E]" : isAssigned ? "text-[#5F7D72] line-through" : isWinner ? "text-[#176B5B]" : "text-[#173A2E]"}`}>
                  {isPending && <span className="text-[#D47713] text-[10px] mr-0.5">⇄</span>}
                  {isAssigned && <span className="text-[#247653] text-[10px] mr-0.5">⇄</span>}
                  {p.nombre} {p.apellido ?? ""}
                </span>
                {isAssigned && (
                  <span className="text-[8px] font-black text-[#247653] leading-tight">▸ {repEntry.replacement.nombre} {repEntry.replacement.apellido ?? ""}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const scoreLabel = hasRes ? (isWO ? "WO" : res.score || "✓") : "Pendiente";
  const scoreStyle = hasRes && canEdit ? "text-[#176B5B] underline cursor-pointer" : hasRes ? "text-[#173A2E]" : "text-[#173A2E]";

  return (
    <div className="grid items-center px-1.5 py-1.5 min-h-[58px] border-b border-[#E4ECEA] last:border-0"
      style={{ gridTemplateColumns: "0.8fr 2.65fr 0.58fr 0.48fr 0.34fr" }}>
      {/* RESULTADOS */}
      <div className="flex items-center justify-center">
        <button onClick={canEdit ? onResultClick : undefined}
          className={`text-[9px] font-black text-center leading-tight ${scoreStyle} ${canEdit && !hasRes ? "hover:text-[#0B8457]" : ""}`}>
          {scoreLabel}
        </button>
      </div>

      {/* PAREJAS */}
      <div className="flex flex-col gap-1 px-1">
        {editFixtureMode ? (
          <button type="button" onClick={() => onTeamTap?.("teamA")}
            className={`text-left rounded-lg px-1 py-0.5 border transition-colors ${selectedSide === "teamA" ? "bg-[#D4ECE8] border-[#1F6D69]" : "border-dashed border-[#B9D9D4] hover:border-[#1F6D69]"}`}>
            {renderTeamPlayers(match.teamA, "teamA")}
          </button>
        ) : renderTeamPlayers(match.teamA, "teamA")}
        <div className="text-[8px] font-black text-[#5F7D72] text-center">—</div>
        {editFixtureMode ? (
          <button type="button" onClick={() => onTeamTap?.("teamB")}
            className={`text-left rounded-lg px-1 py-0.5 border transition-colors ${selectedSide === "teamB" ? "bg-[#D4ECE8] border-[#1F6D69]" : "border-dashed border-[#B9D9D4] hover:border-[#1F6D69]"}`}>
            {renderTeamPlayers(match.teamB, "teamB")}
          </button>
        ) : renderTeamPlayers(match.teamB, "teamB")}
      </div>

      {/* DIA */}
      <div className="text-center">
        <button onClick={canEdit ? onDayClick : undefined} disabled={!canEdit}
          className={`text-[9px] font-black capitalize ${canEdit ? "text-[#176B5B] underline cursor-pointer hover:text-[#0B8457]" : "text-[#173A2E]"}`}>
          {formatDayLabel(scheduleDateMillis ?? 0) || (canEdit ? "Sin día" : "")}
        </button>
      </div>

      {/* HORA */}
      <div className="text-center">
        <button onClick={canEdit ? onTimeClick : undefined} disabled={!canEdit}
          className={`text-[9px] font-black ${canEdit ? "text-[#176B5B] underline cursor-pointer hover:text-[#0B8457]" : "text-[#173A2E]"}`}>
          {match.timeSlot || (canEdit ? "--:--" : "")}
        </button>
      </div>

      {/* ACCIONES */}
      <div className="flex items-center justify-center relative">
        {canEdit && (
          <button onClick={onActionsClick}
            className="w-[22px] h-[22px] bg-[#EDF7F2] border border-[#C9E5D8] rounded-[8px] flex items-center justify-center hover:bg-[#DDF6EF] transition-colors">
            <MoreVertical size={13} className="text-[#086847]" />
          </button>
        )}
        {dotColor && (
          <div className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full border border-white" style={{ background: dotColor }} />
        )}
      </div>
    </div>
  );
}

// ── RoundBlock ─────────────────────────────────────────────────────────────
function RoundBlock({ round, canEdit, onResultClick, onActionsClick, onSuspensionClick, onDayClick, onTimeClick, editFixtureMode, fixtureSwapSelection, onTeamTap }: {
  round: RoundData;
  canEdit: boolean;
  onResultClick: (matchId: string) => void;
  onActionsClick: (matchId: string) => void;
  onSuspensionClick: () => void;
  onDayClick: (matchId: string) => void;
  onTimeClick: (matchId: string) => void;
  editFixtureMode?: boolean;
  fixtureSwapSelection?: FixtureSwapSelection | null;
  onTeamTap?: (matchId: string, side: TeamSide) => void;
}) {
  const status = getRoundStatus(round);
  const style = STATUS_STYLES[status];
  const matchFormat = "three_full_sets";
  const sortedMatches = sortMatchesByTime(round.matches, round);

  return (
    <div className="rounded-xl overflow-hidden border border-[#BCD8D4]">
      {/* Date header */}
      <div className={`px-3 py-2 flex items-center justify-between ${style.headerBg} border-b border-[#9FCFC3]`} style={{ minHeight: 34 }}>
        <span className="text-[13px] font-black text-[#1E5F57] uppercase tracking-[.06em]">
          {round.title ?? `Fecha ${round.number}`}
        </span>
        <div className="flex items-center gap-1.5">
          <div className={`w-[7px] h-[7px] rounded-[4px] ${style.dot}`} />
          <span className={`text-[8px] font-black ${style.text}`}>{style.label}</span>
          {canEdit && (
            <button onClick={onSuspensionClick} className="ml-1 w-5 h-5 rounded-lg bg-white/50 flex items-center justify-center hover:bg-white/80 transition-colors" title="Opciones de fecha">
              <MoreVertical size={11} className="text-[#1E5F57]" />
            </button>
          )}
        </div>
      </div>

      {/* Column header */}
      {round.matches.length > 0 && (
        <div className="grid items-center px-1.5 py-1.5 bg-[#DCEFEB] border-b border-[#BCD8D4]"
          style={{ gridTemplateColumns: "0.8fr 2.65fr 0.58fr 0.48fr 0.34fr", minHeight: 32 }}>
          {["RESULTADOS", "PAREJAS", "DIA", "HORA", ""].map((col, i) => (
            <div key={i} className="text-[8px] font-black text-[#285E59] text-center">{col}</div>
          ))}
        </div>
      )}

      {/* Matches */}
      <div className="bg-white">
        {sortedMatches.length === 0
          ? <div className="px-4 py-4 text-sm text-[#5F7D72] italic text-center">Sin partidos</div>
          : sortedMatches.map(m => (
              <MatchRow
                key={m.id}
                match={m}
                roundStatus={status}
                canEdit={canEdit && status !== "suspended"}
                scheduleDateMillis={getMatchScheduleDateMillis(m, round)}
                onResultClick={() => onResultClick(m.id)}
                onActionsClick={() => onActionsClick(m.id)}
                onDayClick={() => onDayClick(m.id)}
                onTimeClick={() => onTimeClick(m.id)}
                editFixtureMode={editFixtureMode}
                selectedSide={
                  fixtureSwapSelection && fixtureSwapSelection.roundId === round.id && fixtureSwapSelection.matchId === m.id
                    ? fixtureSwapSelection.side
                    : null
                }
                onTeamTap={side => onTeamTap?.(m.id, side)}
              />
            ))
        }
        {round.byeLabels && round.byeLabels.length > 0 && (
          <div className="px-4 py-2 text-[10px] text-[#5F7D72] italic border-t border-[#E4ECEA]">
            Libre: {round.byeLabels.join(", ")}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────
export default function FixturePage() {
  const params = useParams();
  const router = useRouter();
  const ligaId = Array.isArray(params?.id) ? params.id[0] : params?.id as string;

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [liga, setLiga] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Draft = copia local editable antes de guardar a Firestore
  const [fixtureDraft, setFixtureDraft] = useState<FixtureData>({ generatedAtMillis: 0, rounds: [] });

  // Modals
  const [resultTarget, setResultTarget] = useState<{ roundId: string; matchId: string } | null>(null);
  const [actionsTarget, setActionsTarget] = useState<{ roundId: string; matchId: string } | null>(null);
  const [matchMenuTarget, setMatchMenuTarget] = useState<{ roundId: string; matchId: string } | null>(null);
  const [suspensionTarget, setSuspensionTarget] = useState<string | null>(null); // roundId
  const [suspensionInitialMatchIds, setSuspensionInitialMatchIds] = useState<string[] | null>(null);
  const [suspensionInitialRetaking, setSuspensionInitialRetaking] = useState(false);
  const [dayPickerTarget, setDayPickerTarget] = useState<{ roundId: string; matchId: string } | null>(null);
  const [timePickerTarget, setTimePickerTarget] = useState<{ roundId: string; matchId: string } | null>(null);
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [confirmRegenOpen, setConfirmRegenOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [goToPaymentsPrompt, setGoToPaymentsPrompt] = useState(false);
  const [editFixtureMode, setEditFixtureMode] = useState(false);
  const [fixtureSwapSelection, setFixtureSwapSelection] = useState<FixtureSwapSelection | null>(null);

  // Registered players for replacement search
  const [registeredPlayers, setRegisteredPlayers] = useState<any[]>([]);
  const [playersLoaded, setPlayersLoaded] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const toastRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function showToast(msg: string, ok = true) {
    setToast({ msg, ok });
    clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => setToast(null), 3000);
  }

  // Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, u => setCurrentUser(u));
    return unsub;
  }, []);

  // Load league
  useEffect(() => {
    if (!ligaId) return;
    (async () => {
      const snap = await getDoc(doc(db, "leagues", ligaId));
      if (!snap.exists()) { router.push("/dashboard/ligas"); return; }
      const data = { id: snap.id, ...snap.data() };
      setLiga(data);
      setFixtureDraft((data as any).fixture ?? { generatedAtMillis: 0, rounds: [] });
      setLoading(false);
    })();
  }, [ligaId]);

  // Load registered players (for replacement picker)
  useEffect(() => {
    if (playersLoaded) return;
    (async () => {
      const snap = await getDocs(fsQuery(collection(db, "users"), where("accountDeleted", "!=", true)));
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter((u: any) => u.role !== "blocked" && u.role !== "deleted");
      setRegisteredPlayers(all);
      setPlayersLoaded(true);
    })();
  }, []);

  const canEdit = liga?.organizerId === currentUser?.uid;
  const hasFixture = (fixtureDraft?.generatedAtMillis ?? 0) > 0 && (fixtureDraft?.rounds?.length ?? 0) > 0;
  const hasUnsavedChanges = hasFixture && JSON.stringify(fixtureDraft) !== JSON.stringify(liga?.fixture ?? { generatedAtMillis: 0, rounds: [] });
  const validation = liga ? validateFixture(liga) : { valid: false, message: "" };

  // Dias ya usados en el fixture (de rondas con fecha propia), para ofrecerlos
  // como atajo en el selector de dia de un partido.
  const fixtureDayOptions = useMemo(() => {
    const uniqueDates = new Map<number, { dateMillis: number; label: string }>();
    fixtureDraft.rounds.forEach(round => {
      const dateMillis = normalizeDateStartMillis(round.rescheduledDateMillis || round.scheduledDateMillis || 0);
      if (dateMillis && !uniqueDates.has(dateMillis)) {
        uniqueDates.set(dateMillis, { dateMillis, label: `${formatDayLabel(dateMillis)} ${formatShortDateLabel(dateMillis)}` });
      }
    });
    return [...uniqueDates.values()].sort((a, b) => a.dateMillis - b.dateMillis);
  }, [fixtureDraft.rounds]);

  // ── Helpers to find round/match ──────────────────────────────────────────
  function getMatch(roundId: string, matchId: string): MatchData | null {
    const round = fixtureDraft.rounds.find(r => r.id === roundId);
    return round?.matches.find(m => m.id === matchId) ?? null;
  }

  function getRound(roundId: string): RoundData | null {
    return fixtureDraft.rounds.find(r => r.id === roundId) ?? null;
  }

  // ── Update draft helpers ─────────────────────────────────────────────────
  function updateMatchInDraft(roundId: string, matchId: string, updater: (m: MatchData) => MatchData) {
    setFixtureDraft(prev => {
      const rounds = prev.rounds.map(round => {
        if (round.id !== roundId) return round;
        const matches = round.matches.map(m => m.id !== matchId ? m : updater(m));
        const allDone = matches.length > 0 && matches.every(m => m.result?.winner && m.result.winner !== "");
        return { ...round, matches, completedAtMillis: allDone ? (round.completedAtMillis || Date.now()) : 0 };
      });
      return { ...prev, rounds };
    });
  }

  function updateRoundInDraft(roundId: string, updater: (r: RoundData) => RoundData) {
    setFixtureDraft(prev => ({ ...prev, rounds: prev.rounds.map(r => r.id !== roundId ? r : updater(r)) }));
  }

  // Asignacion directa de dia/hora de un partido (sin suspension): para ir
  // completando el fixture partido por partido cuando se generó sin horarios.
  function handleMatchTimeSlotChange(roundId: string, matchId: string, value: string) {
    const sanitized = String(value || "").replace(/[^\d:]/g, "").slice(0, 5);
    updateRoundInDraft(roundId, round => ({
      ...round,
      matches: (round.matches ?? []).map(match =>
        match.id === matchId
          ? {
              ...match,
              timeSlot: sanitized,
              scheduledAtMillis: combineDateAndTimeMillis(
                match.rescheduledDateMillis || round.rescheduledDateMillis || round.scheduledDateMillis || 0,
                sanitized
              ),
            }
          : match
      ),
    }));
    setTimePickerTarget(null);
  }

  function handleMatchDayChange(roundId: string, matchId: string, dateMillis: number) {
    if (!dateMillis) return;
    const selectedDateMillis = normalizeDateStartMillis(dateMillis);
    updateRoundInDraft(roundId, round => {
      const roundDateMillis = normalizeDateStartMillis(round.rescheduledDateMillis || round.scheduledDateMillis || 0);
      return {
        ...round,
        matches: (round.matches ?? []).map(match =>
          match.id === matchId
            ? {
                ...match,
                rescheduledDateMillis: selectedDateMillis === roundDateMillis ? 0 : selectedDateMillis,
                scheduledAtMillis: combineDateAndTimeMillis(selectedDateMillis, match.timeSlot),
              }
            : match
        ),
      };
    });
    setDayPickerTarget(null);
  }

  // ── Save to Firestore ────────────────────────────────────────────────────
  async function saveFixture(fixture: FixtureData) {
    setSaving(true);
    try {
      await updateDoc(doc(db, "leagues", ligaId), { fixture, updatedAt: serverTimestamp() });
      setLiga((p: any) => ({ ...p, fixture }));
      setFixtureDraft(fixture);
      showToast("Fixture guardado.");
    } catch {
      showToast("Error al guardar.", false);
    }
    setSaving(false);
  }

  // ── Handlers ────────────────────────────────────────────────────────────
  function handleSaveResult(roundId: string, matchId: string, result: MatchResult) {
    updateMatchInDraft(roundId, matchId, m => ({ ...m, result, completedAtMillis: result.winner ? Date.now() : 0 }));
    setResultTarget(null);
  }

  function handleSaveReplacements(roundId: string, matchId: string, replacements: Record<string, any>) {
    updateMatchInDraft(roundId, matchId, m => ({ ...m, replacements }));
    setActionsTarget(null);
    showToast("Reemplazos guardados. Presioná GUARDAR CAMBIOS.");
  }

  function closeSuspensionModal() {
    setSuspensionTarget(null);
    setSuspensionInitialMatchIds(null);
    setSuspensionInitialRetaking(false);
  }

  function handleSuspension(roundId: string, data: any) {
    if (data.remove) {
      updateRoundInDraft(roundId, r => clearRoundSuspensionData(r));
      closeSuspensionModal();
      showToast("Suspensión quitada. Presioná GUARDAR CAMBIOS.");
      return;
    }

    const { matchIds, reason, mode, rescheduledDateMillis, markRound } = data;

    setFixtureDraft(prev => {
      const nextRounds = prev.rounds.map(r =>
        r.id === roundId ? buildSuspendedRound(r, matchIds, reason, rescheduledDateMillis, mode, markRound) : r
      );
      return {
        ...prev,
        rounds: mode === "next_week" && markRound ? shiftFutureRoundsAfter(nextRounds, roundId, 7) : nextRounds,
      };
    });
    closeSuspensionModal();
    showToast("Suspensión aplicada. Presioná GUARDAR CAMBIOS.");
  }

  function clearMatchOrRoundSuspension(roundId: string, matchId: string) {
    const round = getRound(roundId);
    const match = round?.matches.find(m => m.id === matchId) ?? null;
    if (!round || !match) return;

    const wholeRound = shouldClearWholeRoundSuspension(round);
    const hasMatchData = hasRoundSuspensionData({ matches: [match] });
    if (!hasMatchData && !wholeRound) return;

    updateRoundInDraft(roundId, r => {
      if (wholeRound) return clearRoundSuspensionData(r);

      const nextMatches = (r.matches ?? []).map(m => (m.id === matchId ? clearMatchSuspensionData(m) : m));
      const hasOtherSuspensions = nextMatches.some(m => m.suspensionMode);

      return {
        ...r,
        ...(!hasOtherSuspensions
          ? { suspendedAtMillis: 0, suspensionReason: "", suspensionMode: "", rescheduledDateMillis: 0 }
          : {}),
        matches: nextMatches,
      };
    });
    setMatchMenuTarget(null);
    showToast(
      wholeRound
        ? "Se quitó la suspensión de toda la fecha. Presioná GUARDAR CAMBIOS."
        : "Se quitó la suspensión de este partido. Presioná GUARDAR CAMBIOS."
    );
  }

  async function handleGenerate(fixture: FixtureData) {
    setGenModalOpen(false);
    setGenerating(true);
    try {
      await saveFixture(fixture);
      showToast("Fixture generado.");
    } catch {
      showToast("Error al generar.", false);
    }
    setGenerating(false);
  }

  async function handleDeleteFixture() {
    setConfirmDeleteOpen(false);
    const empty: FixtureData = { generatedAtMillis: 0, rounds: [] };
    await saveFixture(empty);
    showToast("Fixture eliminado.");
  }

  function handleFixtureTeamTap(roundId: string, matchId: string, side: TeamSide) {
    const match = getMatch(roundId, matchId);
    if (!match) return;
    if (isMatchCompleted(match)) {
      showToast("Este partido ya tiene resultado", false);
      return;
    }

    if (!fixtureSwapSelection) {
      setFixtureSwapSelection({ roundId, matchId, side });
      return;
    }

    if (fixtureSwapSelection.roundId !== roundId) {
      showToast("Solo podés intercambiar parejas dentro de la misma fecha", false);
      setFixtureSwapSelection({ roundId, matchId, side });
      return;
    }

    if (fixtureSwapSelection.matchId === matchId && fixtureSwapSelection.side === side) {
      setFixtureSwapSelection(null);
      return;
    }

    setFixtureDraft(prev => buildFixtureWithSwappedTeams(prev, roundId, fixtureSwapSelection, { matchId, side }));
    setFixtureSwapSelection(null);
    showToast("Parejas intercambiadas. Presioná GUARDAR CAMBIOS.");
  }

  async function handleRegenerateFixture() {
    setConfirmRegenOpen(false);
    try {
      const fixture = generateFixture(liga);
      await saveFixture(fixture);
      showToast("Fixture regenerado.");
    } catch (e: any) {
      showToast(e?.message ?? "Error al regenerar.", false);
    }
  }

  // ── Derived state for modals ─────────────────────────────────────────────
  const activeMatch = resultTarget ? getMatch(resultTarget.roundId, resultTarget.matchId) : null;
  const actionsMatch = actionsTarget ? getMatch(actionsTarget.roundId, actionsTarget.matchId) : null;
  const matchMenuRound = matchMenuTarget ? getRound(matchMenuTarget.roundId) : null;
  const matchMenuMatch = matchMenuTarget ? getMatch(matchMenuTarget.roundId, matchMenuTarget.matchId) : null;
  const suspensionRound = suspensionTarget ? getRound(suspensionTarget) : null;
  const dayPickerRound = dayPickerTarget ? getRound(dayPickerTarget.roundId) : null;
  const dayPickerMatch = dayPickerTarget ? getMatch(dayPickerTarget.roundId, dayPickerTarget.matchId) : null;
  const timePickerMatch = timePickerTarget ? getMatch(timePickerTarget.roundId, timePickerTarget.matchId) : null;
  const matchFormat = liga?.fixtureConfig?.matchFormat ?? "three_full_sets";

  // ── Render ───────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <DashboardLayout title="">
        <div className="flex items-center justify-center py-32">
          <RefreshCw size={22} className="animate-spin text-[#0B8457]" />
        </div>
      </DashboardLayout>
    );
  }

  if (!liga) {
    return (
      <DashboardLayout title="">
        <div className="text-center py-32 text-[#5F7D72]">Liga no encontrada.</div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="">
      <div className="max-w-3xl mx-auto px-4 pb-32 pt-6">

        {/* Breadcrumb */}
        <button onClick={() => router.push(`/dashboard/ligas/${ligaId}`)}
          className="flex items-center gap-1.5 text-sm font-bold text-[#5F7D72] hover:text-[#0B8457] transition-colors mb-6">
          <ChevronLeft size={16} />{liga.nombre ?? "Volver a la liga"}
        </button>

        {/* Header */}
        <div className="mb-6">
          <div className="text-[11px] font-black text-[#1E5F57] uppercase tracking-[.08em] mb-1">Fixture</div>
          <h1 className="text-2xl font-black text-[#173A2E]">{liga.nombre}</h1>
          {liga.categoria && <div className="text-[#5F7D72] text-sm font-semibold mt-0.5">{liga.categoria}</div>}
        </div>

        {/* Unsaved changes banner */}
        {hasUnsavedChanges && (
          <div className="bg-[#FFF3E3] border border-[#E8C58E] rounded-xl px-4 py-3 mb-4 flex items-center gap-3">
            <AlertCircle size={16} className="text-[#D68A2D] flex-shrink-0" />
            <span className="text-sm font-bold text-[#8A5A2B]">Hay cambios sin guardar en el fixture.</span>
          </div>
        )}

        {/* Validation warning (when no fixture and invalid) */}
        {!hasFixture && !validation.valid && (
          <div className="bg-[#FFF1F1] border border-[#F2CACA] rounded-xl px-4 py-3 mb-4">
            <p className="text-sm font-semibold text-[#8C2D2D]">{validation.message}</p>
          </div>
        )}

        {/* Generate button */}
        {!hasFixture && canEdit && (
          <div className="text-center py-12">
            <div className="text-[#5F7D72] text-sm mb-4">Todavía no hay fechas armadas.</div>
            <button onClick={() => setGenModalOpen(true)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0B8457] text-white text-sm font-black hover:bg-[#086847] transition-colors disabled:opacity-40"
              disabled={generating || !validation.valid}>
              {generating ? <RefreshCw size={16} className="animate-spin" /> : <Trophy size={16} />}
              {generating ? "Generando..." : "Generar fixture"}
            </button>
          </div>
        )}

        {/* Editar fixture: banner explicativo */}
        {hasFixture && canEdit && editFixtureMode && (
          <div className="bg-[#E6F3F1] border border-[#1F6D69] rounded-xl px-4 py-3 mb-4 flex items-center gap-3">
            <ArrowLeftRight size={16} className="text-[#1F6D69] flex-shrink-0" />
            <span className="text-sm font-bold text-[#1F6D69]">
              Tocá una pareja y después la otra con la que quieras que se enfrente, dentro de la misma fecha. Al terminar, no te olvides de tocar GUARDAR CAMBIOS.
            </span>
          </div>
        )}

        {/* Rounds */}
        {hasFixture && (
          <div className="flex flex-col gap-3">
            {fixtureDraft.rounds.map(round => (
              <RoundBlock
                key={round.id}
                round={round}
                canEdit={canEdit}
                onResultClick={matchId => setResultTarget({ roundId: round.id, matchId })}
                onActionsClick={matchId => setMatchMenuTarget({ roundId: round.id, matchId })}
                onSuspensionClick={() => setSuspensionTarget(round.id)}
                onDayClick={matchId => setDayPickerTarget({ roundId: round.id, matchId })}
                onTimeClick={matchId => setTimePickerTarget({ roundId: round.id, matchId })}
                editFixtureMode={canEdit && editFixtureMode}
                fixtureSwapSelection={fixtureSwapSelection}
                onTeamTap={(matchId, side) => handleFixtureTeamTap(round.id, matchId, side)}
              />
            ))}
          </div>
        )}

        {/* Fixture options (danger zone) */}
        {hasFixture && canEdit && (
          <div className="mt-8 border border-[#F2C4C4] rounded-xl overflow-hidden">
            <div className="px-5 py-3 bg-[#FFF1F1] border-b border-[#F2C4C4]">
              <div className="text-xs font-black text-[#994646] uppercase tracking-wider">Zona peligrosa</div>
            </div>
            <div className="px-5 py-4 flex flex-col sm:flex-row gap-3">
              <button onClick={() => setConfirmRegenOpen(true)}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-[#F2C4C4] text-sm font-black text-[#994646] hover:bg-[#FFF1F1] transition-colors">
                <RefreshCw size={14} />Regenerar fixture
              </button>
              <button onClick={() => { setEditFixtureMode(m => !m); setFixtureSwapSelection(null); }}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm font-black transition-colors ${editFixtureMode ? "bg-[#1F6D69] text-white border-[#1F6D69]" : "border-[#B9D9D4] text-[#1F6D69] hover:bg-[#E6F3F1]"}`}>
                <ArrowLeftRight size={14} />{editFixtureMode ? "Listo, terminar" : "Editar fixture"}
              </button>
              <button onClick={() => setConfirmDeleteOpen(true)}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#D64545] text-white text-sm font-black hover:bg-[#B83030] transition-colors">
                <Trash2 size={14} />Eliminar fixture
              </button>
            </div>
          </div>
        )}

      </div>

      {/* ── Sticky save button ── */}
      {hasUnsavedChanges && canEdit && (
        <div className="fixed bottom-6 left-0 right-0 flex justify-center z-50 px-4">
          <button onClick={() => saveFixture(fixtureDraft)} disabled={saving}
            className="flex items-center gap-2 px-8 py-3.5 rounded-xl bg-[#0B8457] text-white text-sm font-black shadow-xl hover:bg-[#086847] transition-colors disabled:opacity-60">
            {saving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
            {saving ? "Guardando..." : "GUARDAR CAMBIOS"}
          </button>
        </div>
      )}

      {/* ── Modals ── */}
      {genModalOpen && liga && (
        <GenerateModal league={liga} onClose={() => setGenModalOpen(false)} onGenerate={handleGenerate} />
      )}

      {activeMatch && resultTarget && (
        <ResultModal
          match={activeMatch}
          matchFormat={matchFormat}
          onClose={() => setResultTarget(null)}
          onSave={result => handleSaveResult(resultTarget.roundId, resultTarget.matchId, result)}
        />
      )}

      {actionsMatch && actionsTarget && (
        <ReplacementModal
          match={actionsMatch}
          registeredPlayers={registeredPlayers}
          onClose={() => setActionsTarget(null)}
          onSave={replacements => handleSaveReplacements(actionsTarget.roundId, actionsTarget.matchId, replacements)}
        />
      )}

      {matchMenuRound && matchMenuMatch && matchMenuTarget && (
        <MatchOptionsMenu
          round={matchMenuRound}
          match={matchMenuMatch}
          onClose={() => setMatchMenuTarget(null)}
          onReplacements={() => { setActionsTarget(matchMenuTarget); setMatchMenuTarget(null); }}
          onReschedule={() => {
            setSuspensionTarget(matchMenuTarget.roundId);
            setSuspensionInitialMatchIds([matchMenuTarget.matchId]);
            setSuspensionInitialRetaking(false);
            setMatchMenuTarget(null);
          }}
          onRetake={() => {
            setSuspensionTarget(matchMenuTarget.roundId);
            setSuspensionInitialRetaking(true);
            setSuspensionInitialMatchIds(null);
            setMatchMenuTarget(null);
          }}
          onClearSuspension={() => clearMatchOrRoundSuspension(matchMenuTarget.roundId, matchMenuTarget.matchId)}
        />
      )}

      {suspensionRound && suspensionTarget && (
        <SuspensionModal
          round={suspensionRound}
          allRounds={fixtureDraft.rounds}
          initialScope={suspensionInitialMatchIds ? SUSPENSION_SCOPES.SELECTED_MATCHES : undefined}
          initialMatchIds={suspensionInitialMatchIds ?? undefined}
          initialRetaking={suspensionInitialRetaking}
          onClose={closeSuspensionModal}
          onApply={data => handleSuspension(suspensionTarget, data)}
        />
      )}

      {dayPickerMatch && dayPickerTarget && (
        <MatchDayModal
          match={dayPickerMatch}
          dayOptions={fixtureDayOptions}
          currentDateMillis={getMatchScheduleDateMillis(dayPickerMatch, dayPickerRound ?? { id: "", number: 0, title: "", matches: [] })}
          onClose={() => setDayPickerTarget(null)}
          onSelect={dateMillis => handleMatchDayChange(dayPickerTarget.roundId, dayPickerTarget.matchId, dateMillis)}
        />
      )}

      {timePickerMatch && timePickerTarget && (
        <MatchTimeModal
          match={timePickerMatch}
          onClose={() => setTimePickerTarget(null)}
          onSelect={value => handleMatchTimeSlotChange(timePickerTarget.roundId, timePickerTarget.matchId, value)}
        />
      )}

      {/* Confirm regenerate */}
      {confirmRegenOpen && (
        <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-[22px] p-7 w-full max-w-sm shadow-2xl">
            <h3 className="font-black text-[#173A2E] text-lg mb-2">¿Regenerar fixture?</h3>
            <p className="text-sm text-[#5F7D72] mb-5">Se perderán todos los resultados y cambios actuales.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmRegenOpen(false)} className="flex-1 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#173A2E]">Cancelar</button>
              <button onClick={handleRegenerateFixture} className="flex-1 py-3 rounded-xl bg-[#D64545] text-white text-sm font-black">Regenerar</button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm delete */}
      {confirmDeleteOpen && (
        <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-[22px] p-7 w-full max-w-sm shadow-2xl">
            <h3 className="font-black text-[#173A2E] text-lg mb-2">¿Eliminar fixture?</h3>
            <p className="text-sm text-[#5F7D72] mb-5">Esta acción es irreversible. Se eliminarán todas las fechas y resultados.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDeleteOpen(false)} className="flex-1 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#173A2E]">Cancelar</button>
              <button onClick={handleDeleteFixture} className="flex-1 py-3 rounded-xl bg-[#D64545] text-white text-sm font-black">Eliminar</button>
            </div>
          </div>
        </div>
      )}

      {/* Go to payments prompt */}
      {goToPaymentsPrompt && (
        <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-[22px] p-7 w-full max-w-sm shadow-2xl text-center">
            <div className="text-3xl mb-3">🎾</div>
            <h3 className="font-black text-[#086847] text-lg mb-2">¡Fecha completada!</h3>
            <p className="text-sm text-[#5F7D72] mb-5">¿Querés revisar los pagos de esta liga?</p>
            <div className="flex gap-3">
              <button onClick={() => setGoToPaymentsPrompt(false)} className="flex-1 py-3 rounded-xl bg-[#ECF8F2] border border-[#CFE7DC] text-sm font-black text-[#173A2E]">Ahora no</button>
              <button onClick={() => router.push(`/dashboard/ligas/${ligaId}?tab=pagos`)}
                className="flex-1 py-3 rounded-xl bg-[#0B8457] text-white text-sm font-black">Ver pagos</button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast msg={toast.msg} ok={toast.ok} />}
    </DashboardLayout>
  );
}
