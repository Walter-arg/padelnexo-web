"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Trophy,
  Users,
  AlertCircle,
  Building2,
  CalendarDays,
  Smartphone,
  Apple,
} from "lucide-react";
import {
  fetchPublicLeagueInfo,
  submitPublicLeagueRegistration,
  type PublicLeagueInfo,
  type PublicLeaguePlayerInput,
  type PublicLeagueFixtureRound,
} from "@/lib/publicLeagueRegistration";
import { CATEGORY_OPTIONS } from "@/lib/publicRegistration";
import { buildStandings } from "@/lib/leagueStandings";
import LeagueStandingsTable from "@/components/LeagueStandingsTable";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/appStoreLinks";

type PlayerForm = { nombre: string; apellido: string; categoria: string; telefono: string; email: string };
const EMPTY_PLAYER: PlayerForm = { nombre: "", apellido: "", categoria: "", telefono: "", email: "" };

type Tab = "inscripcion" | "posiciones" | "fixture" | "proxima";

function StoreBadges() {
  return (
    <div className="flex gap-2 justify-center mt-3">
      <a href={APP_STORE_URL} target="_blank" rel="noreferrer"
        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white"
        style={{ background: "#173A2E" }}>
        <Apple size={14} /> App Store
      </a>
      <a href={PLAY_STORE_URL} target="_blank" rel="noreferrer"
        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white"
        style={{ background: "#173A2E" }}>
        <Smartphone size={14} /> Play Store
      </a>
    </div>
  );
}

function PlayerFields({
  title, value, onChange, requireCategory,
}: { title: string; value: PlayerForm; onChange: (next: PlayerForm) => void; requireCategory: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs font-black uppercase" style={{ color: "#5F7D72" }}>{title}</p>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs font-bold block mb-1" style={{ color: "#5F7D72" }}>Nombre</label>
          <input value={value.nombre} onChange={(e) => onChange({ ...value, nombre: e.target.value })}
            className="w-full border rounded-xl px-3 py-2.5 text-sm" style={{ borderColor: "#CFE7DC" }} />
        </div>
        <div>
          <label className="text-xs font-bold block mb-1" style={{ color: "#5F7D72" }}>Apellido</label>
          <input value={value.apellido} onChange={(e) => onChange({ ...value, apellido: e.target.value })}
            className="w-full border rounded-xl px-3 py-2.5 text-sm" style={{ borderColor: "#CFE7DC" }} />
        </div>
      </div>
      {requireCategory && (
        <div>
          <label className="text-xs font-bold block mb-1" style={{ color: "#5F7D72" }}>Categoría</label>
          <select value={value.categoria} onChange={(e) => onChange({ ...value, categoria: e.target.value })}
            className="w-full border rounded-xl px-3 py-2.5 text-sm bg-white" style={{ borderColor: "#CFE7DC" }}>
            <option value="">Seleccionar categoría</option>
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label className="text-xs font-bold block mb-1" style={{ color: "#5F7D72" }}>Teléfono de contacto</label>
        <input value={value.telefono} onChange={(e) => onChange({ ...value, telefono: e.target.value })}
          className="w-full border rounded-xl px-3 py-2.5 text-sm" style={{ borderColor: "#CFE7DC" }}
          placeholder="Ej: 11 2345-6789" />
      </div>
      <div>
        <label className="text-xs font-bold block mb-1" style={{ color: "#5F7D72" }}>Email (opcional)</label>
        <input type="email" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })}
          className="w-full border rounded-xl px-3 py-2.5 text-sm" style={{ borderColor: "#CFE7DC" }}
          placeholder="tu@email.com" />
        <p className="text-[11px] mt-1" style={{ color: "#9BB8AE" }}>Para ver la liga en la app</p>
      </div>
    </div>
  );
}

function formatRoundDate(round: PublicLeagueFixtureRound): string {
  if (!round.scheduledDateMillis) return round.scheduleLabel || "";
  return new Date(round.scheduledDateMillis).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

function RoundMatches({ round }: { round: PublicLeagueFixtureRound }) {
  return (
    <div className="rounded-2xl border overflow-hidden mb-3" style={{ borderColor: "#CFE7DC" }}>
      <div className="px-4 py-2.5 flex items-center gap-2" style={{ background: "#F6FBF8", borderBottom: "1px solid #CFE7DC" }}>
        <CalendarDays size={13} style={{ color: "#086847" }} />
        <span className="text-xs font-black" style={{ color: "#173A2E" }}>
          {round.title}{formatRoundDate(round) ? ` · ${formatRoundDate(round)}` : ""}
        </span>
      </div>
      <div className="flex flex-col divide-y" style={{ borderColor: "#F0F7F4" }}>
        {round.matches.length === 0 && (
          <p className="text-xs py-4 text-center" style={{ color: "#9BB8AE" }}>Sin partidos cargados.</p>
        )}
        {round.matches.map((match) => {
          const labelA = match.teamA.label || match.teamA.players.map((p) => p.nombre).join(" / ") || "A confirmar";
          const labelB = match.teamB.label || match.teamB.players.map((p) => p.nombre).join(" / ") || "A confirmar";
          const played = Boolean(match.result?.winner);
          const score = match.result?.sets?.length
            ? match.result.sets.map((s) => `${s.own}-${s.rival}`).join(" ")
            : match.result?.score || "";
          return (
            <div key={match.id} className="px-4 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold truncate" style={{ color: played && match.result.winner === "teamA" ? "#0B8457" : "#173A2E" }}>{labelA}</p>
                <p className="text-sm font-bold truncate" style={{ color: played && match.result.winner === "teamB" ? "#0B8457" : "#173A2E" }}>{labelB}</p>
              </div>
              <div className="text-right flex-shrink-0">
                {played ? (
                  <span className="text-xs font-black" style={{ color: "#086847" }}>{score}</span>
                ) : match.timeSlot ? (
                  <span className="text-xs font-bold" style={{ color: "#5F7D72" }}>{match.timeSlot}</span>
                ) : (
                  <span className="text-xs" style={{ color: "#9BB8AE" }}>A jugarse</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function LigaClient({ leagueId }: { leagueId: string }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [info, setInfo] = useState<PublicLeagueInfo | null>(null);
  const [tab, setTab] = useState<Tab>("inscripcion");

  const [player1, setPlayer1] = useState<PlayerForm>(EMPTY_PLAYER);
  const [player2, setPlayer2] = useState<PlayerForm>(EMPTY_PLAYER);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!leagueId) return;
    (async () => {
      try {
        setLoading(true);
        const data = await fetchPublicLeagueInfo(leagueId);
        setInfo(data);
        setTab(data.open ? "inscripcion" : data.followEnabled ? "posiciones" : "inscripcion");
      } catch (error: any) {
        setLoadError(error?.message || "No pudimos cargar la liga.");
      } finally {
        setLoading(false);
      }
    })();
  }, [leagueId]);

  const requireCategory = info?.modalidadCategoria === "suma";
  const isPair = info?.teamType === "pair";

  const standings = useMemo(() => (info?.followEnabled ? buildStandings(info) : []), [info]);
  const isIndividual = info?.teamType === "individual";
  const isFreePosition = info?.individualSideMode === "libre";

  const nextRound = useMemo(() => {
    const rounds = info?.fixture?.rounds || [];
    return rounds.find((r) => !r.completedAtMillis) || rounds[rounds.length - 1] || null;
  }, [info]);

  async function handleSubmit() {
    if (!player1.nombre.trim() || !player1.apellido.trim()) {
      setSubmitError("Completá tu nombre y apellido.");
      return;
    }
    if (isPair && (!player2.nombre.trim() || !player2.apellido.trim())) {
      setSubmitError("Completá el nombre y apellido de tu compañero/a.");
      return;
    }
    if (requireCategory && (!player1.categoria || (isPair && !player2.categoria))) {
      setSubmitError("Seleccioná la categoría de cada jugador.");
      return;
    }
    const hasPhone = isPair
      ? Boolean(player1.telefono.trim() || player2.telefono.trim())
      : Boolean(player1.telefono.trim());
    if (!hasPhone) {
      setSubmitError("Cargá al menos un teléfono de contacto.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");

    try {
      const buildPayload = (p: PlayerForm): PublicLeaguePlayerInput => ({
        nombre: p.nombre.trim(), apellido: p.apellido.trim(), categoria: p.categoria,
        telefono: p.telefono.trim(), email: p.email.trim(),
      });
      await submitPublicLeagueRegistration({
        leagueId,
        player1: buildPayload(player1),
        player2: isPair ? buildPayload(player2) : null,
        notes: notes.trim(),
      });
      setDone(true);
    } catch (error: any) {
      setSubmitError(error?.message || "No pudimos enviar la inscripción.");
    } finally {
      setSubmitting(false);
    }
  }

  const availableTabs: { key: Tab; label: string }[] = [];
  if (info?.open) availableTabs.push({ key: "inscripcion", label: "Inscripción" });
  if (info?.followEnabled) {
    availableTabs.push({ key: "posiciones", label: "Posiciones" });
    availableTabs.push({ key: "fixture", label: "Fixture" });
    availableTabs.push({ key: "proxima", label: "Próxima fecha" });
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: "#F6FBF8" }}>
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2 mb-5">
          <Trophy size={22} style={{ color: "#0B8457" }} />
          <span className="font-black text-lg" style={{ color: "#173A2E" }}>PadelNexo</span>
        </div>

        <div className="rounded-[22px] shadow-sm border p-6" style={{ background: "#FFFFFF", borderColor: "#CFE7DC" }}>
          {loading ? (
            <div className="flex flex-col items-center py-10 gap-3">
              <Loader2 size={28} className="animate-spin" style={{ color: "#0B8457" }} />
              <p className="text-sm font-semibold" style={{ color: "#5F7D72" }}>Cargando liga…</p>
            </div>
          ) : loadError || !info ? (
            <div className="flex flex-col items-center py-10 gap-3 text-center">
              <AlertCircle size={28} style={{ color: "#B24343" }} />
              <p className="text-sm font-bold" style={{ color: "#173A2E" }}>{loadError || "No encontramos la liga."}</p>
            </div>
          ) : done ? (
            <div className="flex flex-col items-center py-10 gap-3 text-center">
              <CheckCircle2 size={36} style={{ color: "#0B8457" }} />
              <p className="font-black text-base" style={{ color: "#173A2E" }}>¡Listo, tu inscripción fue enviada!</p>
              <p className="text-sm" style={{ color: "#5F7D72" }}>
                El organizador la va a revisar y confirmar. Si tenés dudas, contactalo directamente.
              </p>
              {info.followEnabled && (
                <p className="text-sm font-bold" style={{ color: "#086847" }}>
                  Guardá este link para seguir la liga.
                </p>
              )}
              <StoreBadges />
            </div>
          ) : (
            <>
              <div className="mb-4">
                <h1 className="font-black text-xl leading-tight" style={{ color: "#173A2E" }}>{info.nombre}</h1>
                {info.venueName && (
                  <p className="text-sm font-bold mt-1 flex items-center gap-1.5" style={{ color: "#2F8FCF" }}>
                    <Building2 size={14} /> {info.venueName}
                  </p>
                )}
                <p className="text-sm font-semibold mt-1 flex items-center gap-1.5" style={{ color: "#5F7D72" }}>
                  <CalendarDays size={14} /> {info.scheduleLabel}
                </p>
                <div className="flex items-center gap-2 mt-2 text-xs font-bold" style={{ color: "#5F7D72" }}>
                  <Users size={14} />
                  {info.teamType === "individual" ? "Individual" : "En pareja"} · {info.categoria}
                  {info.roundPricePerPlayer > 0 ? ` · $${info.roundPricePerPlayer} por fecha` : " · Sin costo por fecha"}
                </div>
              </div>

              {availableTabs.length > 1 && (
                <div className="flex gap-1.5 mb-4 overflow-x-auto">
                  {availableTabs.map((t) => (
                    <button key={t.key} onClick={() => setTab(t.key)}
                      className="px-3 py-1.5 rounded-full text-xs font-black whitespace-nowrap"
                      style={tab === t.key
                        ? { background: "#086847", color: "#fff" }
                        : { background: "#F0F7F4", color: "#5F7D72" }}>
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              {!info.open && !info.followEnabled && (
                <div className="flex flex-col items-center py-6 gap-3 text-center">
                  <p className="text-sm font-bold" style={{ color: "#173A2E" }}>
                    Para seguir esta liga, descargá la app.
                  </p>
                  <StoreBadges />
                </div>
              )}

              {info.open && tab === "inscripcion" && (
                <div className="flex flex-col gap-4">
                  <PlayerFields title={isPair ? "Jugador 1 (vos)" : "Tus datos"} value={player1} onChange={setPlayer1} requireCategory={!!requireCategory} />
                  {isPair && (
                    <PlayerFields title="Jugador 2 (tu compañero/a)" value={player2} onChange={setPlayer2} requireCategory={!!requireCategory} />
                  )}
                  <div>
                    <label className="text-xs font-bold block mb-1" style={{ color: "#5F7D72" }}>
                      Observaciones para el organizador (opcional)
                    </label>
                    <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
                      className="w-full border rounded-xl px-3 py-2.5 text-sm resize-none" style={{ borderColor: "#CFE7DC" }}
                      placeholder="Ej: jugamos siempre los martes" />
                  </div>
                  {submitError && <p className="text-xs font-bold" style={{ color: "#B24343" }}>{submitError}</p>}
                  <button onClick={handleSubmit} disabled={submitting}
                    className="w-full py-3 rounded-xl text-sm font-black text-white disabled:opacity-50 mt-1"
                    style={{ background: "#0B8457" }}>
                    {submitting ? "Enviando…" : "Enviar inscripción"}
                  </button>
                </div>
              )}

              {info.followEnabled && tab === "posiciones" && (
                standings.length === 0 ? (
                  <p className="text-center py-10 text-sm" style={{ color: "#5F7D72" }}>Todavía no hay resultados cargados.</p>
                ) : isIndividual && !isFreePosition ? (
                  ["drive", "reves"].map((lado) => {
                    const rows = standings.filter((r) => info.players?.find((p) => p.id === r.id && p.ladoJuego === lado));
                    if (rows.length === 0) return null;
                    return (
                      <div key={lado} className="rounded-2xl overflow-hidden mb-3" style={{ border: "1px solid #CFE7DC" }}>
                        <div className="px-4 py-2 font-black text-sm" style={{ color: "#173A2E", background: "#F6FBF8", borderBottom: "1px solid #CFE7DC" }}>
                          {lado === "drive" ? "Drive" : "Revés"}
                        </div>
                        <LeagueStandingsTable rows={rows} />
                      </div>
                    );
                  })
                ) : (
                  <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid #CFE7DC" }}>
                    <LeagueStandingsTable rows={standings} />
                  </div>
                )
              )}

              {info.followEnabled && tab === "fixture" && (
                (info.fixture?.rounds?.length ?? 0) === 0 ? (
                  <p className="text-center py-10 text-sm" style={{ color: "#5F7D72" }}>Todavía no se armó el fixture.</p>
                ) : (
                  info.fixture!.rounds.map((round) => <RoundMatches key={round.id} round={round} />)
                )
              )}

              {info.followEnabled && tab === "proxima" && (
                !nextRound ? (
                  <p className="text-center py-10 text-sm" style={{ color: "#5F7D72" }}>Todavía no hay una próxima fecha.</p>
                ) : (
                  <RoundMatches round={nextRound} />
                )
              )}

              <div className="mt-5 pt-4 border-t text-center" style={{ borderColor: "#F0F7F4" }}>
                <p className="text-xs font-semibold mb-1" style={{ color: "#9BB8AE" }}>¿No tenés la app todavía?</p>
                <StoreBadges />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
