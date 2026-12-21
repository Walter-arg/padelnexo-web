"use client";

import { useEffect, useMemo, useState } from "react";
import { MapPin, Loader2, AlertCircle, CheckCircle2, Smartphone, Apple, Clock, MessageCircle, XCircle } from "lucide-react";
import {
  buildPublicTurnoDayOptions,
  cancelPublicTurnoReservation,
  fetchPublicTurnoComplexInfo,
  getAvailableSlotsForCourt,
  isDurationAvailableForCourt,
  submitPublicTurnoReservation,
  type PublicTurnoComplexInfo,
  type PublicTurnoCourt,
} from "@/lib/publicTurnoBooking";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/appStoreLinks";

function formatCurrency(value = 0) {
  return Number(value || 0).toLocaleString("es-AR", {
    currency: "ARS",
    maximumFractionDigits: 0,
    style: "currency",
  });
}

// Reserva de turno 100% online, sin necesidad de descargar la app (ver
// turnosConfigs.onlineBookingEnabled, activable por el organizador desde
// Preferencias en TurnosScreen.js). A diferencia de /invitar/turno, esta
// pagina NO esta en el dominio de Universal Links/App Links (ver app.json y
// .well-known/apple-app-site-association): siempre se abre en el navegador,
// aunque la app este instalada. El pago queda fuera de este flujo (se
// coordina con el organizador, igual que una reserva en efectivo/transferencia
// desde la app) - ver turnoReservations.paymentMethod "a_confirmar".
export default function ReservarTurnoClient({
  organizerId,
  complexKey,
}: {
  organizerId: string;
  complexKey: string;
}) {
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<PublicTurnoComplexInfo | null>(null);
  const [loadError, setLoadError] = useState("");

  const [selectedCourtId, setSelectedCourtId] = useState("");
  const [selectedDateMillis, setSelectedDateMillis] = useState<number | null>(null);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [selectedDuration, setSelectedDuration] = useState(90);
  const [playerName, setPlayerName] = useState("");
  const [playerPhone, setPlayerPhone] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<{ id: string; status: string } | null>(null);

  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  const dayOptions = useMemo(() => buildPublicTurnoDayOptions(14), []);

  useEffect(() => {
    if (!organizerId || !complexKey) return;
    (async () => {
      try {
        setLoading(true);
        const data = await fetchPublicTurnoComplexInfo(organizerId, complexKey);
        setInfo(data);
        if (data.courts[0]) setSelectedCourtId(data.courts[0].id);
        if (dayOptions[0]) setSelectedDateMillis(dayOptions[0].dateMillis);
      } catch (error: any) {
        setLoadError(error?.message || "No pudimos cargar el complejo.");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizerId, complexKey]);

  const selectedCourt: PublicTurnoCourt | undefined = info?.courts.find((court) => court.id === selectedCourtId);

  const availableSlots = useMemo(() => {
    if (!selectedCourt || !selectedDateMillis) return [];
    return getAvailableSlotsForCourt(selectedCourt, selectedDateMillis).filter((slot) =>
      isDurationAvailableForCourt(selectedCourt, selectedDateMillis, slot, selectedDuration)
    );
  }, [selectedCourt, selectedDateMillis, selectedDuration]);

  const price = selectedCourt
    ? selectedDuration === 90
      ? selectedCourt.price90
      : selectedCourt.price60
    : 0;

  function handleSelectCourt(courtId: string) {
    setSelectedCourtId(courtId);
    setSelectedSlot("");
  }

  function handleSelectDay(dateMillis: number) {
    setSelectedDateMillis(dateMillis);
    setSelectedSlot("");
  }

  function handleSelectDuration(duration: number) {
    setSelectedDuration(duration);
    setSelectedSlot("");
  }

  async function handleSubmit() {
    if (!selectedCourt || !selectedDateMillis || !selectedSlot) {
      setSubmitError("Elegí cancha, día y horario.");
      return;
    }
    if (!playerName.trim() || !playerPhone.trim()) {
      setSubmitError("Completá tu nombre y teléfono.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");

    try {
      const data = await submitPublicTurnoReservation({
        organizerId,
        complexKey,
        courtId: selectedCourt.id,
        dateMillis: selectedDateMillis,
        time: selectedSlot,
        durationMinutes: selectedDuration,
        playerName: playerName.trim(),
        playerPhone: playerPhone.trim(),
      });
      setResult(data);
    } catch (error: any) {
      setSubmitError(error?.message || "No pudimos crear la reserva.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelReservation() {
    if (!result) return;

    setCancelling(true);
    setCancelError("");

    try {
      const data = await cancelPublicTurnoReservation(result.id);
      setResult(data);
      setConfirmCancelOpen(false);
    } catch (error: any) {
      setCancelError(error?.message || "No pudimos cancelar el turno.");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: "#F5F9FE" }}>
      <div className="w-full max-w-lg">
        <div className="flex items-center justify-center gap-2 mb-5">
          <MapPin size={22} style={{ color: "#2F6FCF" }} />
          <span className="font-black text-lg" style={{ color: "#173A2E" }}>PadelNexo</span>
        </div>

        <div className="rounded-[22px] shadow-sm border p-6 sm:p-8" style={{ background: "#FFFFFF", borderColor: "#C9DCF5" }}>
          {loading ? (
            <div className="flex flex-col items-center py-10 gap-3">
              <Loader2 size={28} className="animate-spin" style={{ color: "#2F6FCF" }} />
            </div>
          ) : loadError || !info ? (
            <div className="flex flex-col items-center py-10 gap-3 text-center">
              <AlertCircle size={28} style={{ color: "#B24343" }} />
              <p className="text-sm font-bold" style={{ color: "#173A2E" }}>{loadError || "No encontramos este complejo."}</p>
            </div>
          ) : !info.onlineBookingEnabled ? (
            <div className="flex flex-col items-center py-6 gap-3 text-center">
              {info.organizerLogoUrl ? (
                <img src={info.organizerLogoUrl} alt="" className="w-20 h-20 rounded-full object-cover border-2"
                  style={{ borderColor: "#D5EADF" }} />
              ) : null}
              <div>
                <h1 className="font-black text-3xl leading-tight" style={{ color: "#173A2E" }}>{info.name}</h1>
                {info.address ? <p className="text-xs mt-1" style={{ color: "#9BB8AE" }}>{info.address}</p> : null}
              </div>
              <p className="text-sm" style={{ color: "#5F7D72" }}>
                Este complejo todavía no tiene activada la reserva online. Podés reservar desde la app PadelNexo.
              </p>
              <div className="flex gap-2 mt-3">
                <a href={APP_STORE_URL} target="_blank" rel="noreferrer"
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold text-white"
                  style={{ background: "#173A2E" }}>
                  <Apple size={16} /> App Store
                </a>
                <a href={PLAY_STORE_URL} target="_blank" rel="noreferrer"
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold text-white"
                  style={{ background: "#173A2E" }}>
                  <Smartphone size={16} /> Play Store
                </a>
              </div>
            </div>
          ) : result ? (
            <div className="flex flex-col items-center py-10 gap-3 text-center">
              {result.status === "cancelled" ? (
                <>
                  <XCircle size={32} style={{ color: "#B24343" }} />
                  <h1 className="font-black text-xl" style={{ color: "#173A2E" }}>Turno cancelado</h1>
                  <p className="text-sm" style={{ color: "#5F7D72" }}>Tu turno quedó cancelado.</p>
                </>
              ) : (
                <>
                  <CheckCircle2 size={32} style={{ color: "#1A7F5A" }} />
                  <h1 className="font-black text-xl" style={{ color: "#173A2E" }}>
                    {result.status === "confirmed" ? "¡Turno confirmado!" : "¡Turno reservado!"}
                  </h1>
                  <p className="text-sm" style={{ color: "#5F7D72" }}>
                    {result.status === "confirmed"
                      ? "Tu turno quedó confirmado. El organizador coordinará el pago con vos."
                      : "Tu turno quedó pendiente de confirmación del organizador, que se va a contactar para coordinar el pago."}
                  </p>

                  <div className="flex flex-col gap-2 w-full mt-3">
                    {!confirmCancelOpen ? (
                      <button
                        onClick={() => setConfirmCancelOpen(true)}
                        className="px-4 py-2.5 rounded-xl text-sm font-bold"
                        style={{ background: "#FBEAEA", color: "#B24343" }}
                      >
                        Cancelar turno
                      </button>
                    ) : (
                      <div className="flex flex-col gap-2 p-3 rounded-xl text-left" style={{ background: "#FBEAEA" }}>
                        <p className="text-sm font-bold" style={{ color: "#B24343" }}>
                          ¿Seguro que querés cancelar el turno?
                        </p>
                        {cancelError ? (
                          <p className="text-xs font-bold" style={{ color: "#B24343" }}>{cancelError}</p>
                        ) : null}
                        <div className="flex gap-2">
                          <button
                            onClick={() => setConfirmCancelOpen(false)}
                            disabled={cancelling}
                            className="flex-1 px-3 py-2 rounded-xl text-sm font-bold disabled:opacity-60"
                            style={{ background: "#FFFFFF", color: "#173A2E", border: "1px solid #E3B8B8" }}
                          >
                            Volver
                          </button>
                          <button
                            onClick={handleCancelReservation}
                            disabled={cancelling}
                            className="flex-1 px-3 py-2 rounded-xl text-sm font-black text-white disabled:opacity-60"
                            style={{ background: "#B24343" }}
                          >
                            {cancelling ? "Cancelando..." : "Sí, cancelar"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col items-center text-center gap-2 pb-1">
                {info.organizerLogoUrl ? (
                  <img src={info.organizerLogoUrl} alt="" className="w-20 h-20 rounded-full object-cover border-2"
                    style={{ borderColor: "#D5EADF" }} />
                ) : null}
                <div>
                  <h1 className="font-black text-3xl leading-tight" style={{ color: "#173A2E" }}>{info.name}</h1>
                  {info.address ? <p className="text-xs mt-1" style={{ color: "#9BB8AE" }}>{info.address}</p> : null}
                </div>
                <p className="text-xs font-black uppercase tracking-wide mt-1" style={{ color: "#2F6FCF" }}>
                  Reservar turno online
                </p>
              </div>

              {!info.courts.length ? (
                <p className="text-sm" style={{ color: "#5F7D72" }}>
                  Este complejo todavía no tiene canchas habilitadas para reservar.
                </p>
              ) : (
                <>
                  <div>
                    <p className="text-xs font-bold mb-2" style={{ color: "#5F7D72" }}>CANCHA</p>
                    <div className="flex flex-wrap gap-2">
                      {info.courts.map((court) => (
                        <button
                          key={court.id}
                          onClick={() => handleSelectCourt(court.id)}
                          className="px-3 py-2 rounded-xl text-sm font-bold border"
                          style={
                            court.id === selectedCourtId
                              ? { background: "#173A2E", borderColor: "#173A2E", color: "#FFFFFF" }
                              : { background: "#F5F9FE", borderColor: "#C9DCF5", color: "#173A2E" }
                          }
                        >
                          {court.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-bold mb-2" style={{ color: "#5F7D72" }}>DÍA</p>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {dayOptions.map((day) => (
                        <button
                          key={day.dateMillis}
                          onClick={() => handleSelectDay(day.dateMillis)}
                          className="px-3 py-2 rounded-xl text-sm font-bold border shrink-0"
                          style={
                            day.dateMillis === selectedDateMillis
                              ? { background: "#173A2E", borderColor: "#173A2E", color: "#FFFFFF" }
                              : { background: "#F5F9FE", borderColor: "#C9DCF5", color: "#173A2E" }
                          }
                        >
                          {day.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-bold mb-2" style={{ color: "#5F7D72" }}>DURACIÓN</p>
                    <div className="flex gap-2">
                      {[60, 90].map((duration) => (
                        <button
                          key={duration}
                          onClick={() => handleSelectDuration(duration)}
                          className="px-3 py-2 rounded-xl text-sm font-bold border"
                          style={
                            duration === selectedDuration
                              ? { background: "#173A2E", borderColor: "#173A2E", color: "#FFFFFF" }
                              : { background: "#F5F9FE", borderColor: "#C9DCF5", color: "#173A2E" }
                          }
                        >
                          {duration} min
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-sm font-black" style={{ color: "#2F6FCF" }}>HORARIOS DISPONIBLES</p>
                      {info.organizerWhatsAppNumber ? (
                        <a
                          href={`https://wa.me/${info.organizerWhatsAppNumber}?text=${encodeURIComponent(
                            `Tenes alguna duda? Comunicate con ${info.name}`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold shrink-0"
                          style={{ background: "#E5F7EC", color: "#1A7F5A" }}
                        >
                          <MessageCircle size={13} /> WhatsApp
                        </a>
                      ) : null}
                    </div>
                    {!availableSlots.length ? (
                      <p className="text-sm" style={{ color: "#9BB8AE" }}>No hay horarios disponibles ese día.</p>
                    ) : (
                      <div className="flex flex-wrap justify-center gap-2">
                        {availableSlots.map((slot) => (
                          <button
                            key={slot}
                            onClick={() => setSelectedSlot(slot)}
                            className="flex items-center justify-center gap-1 w-[92px] py-2 rounded-xl text-sm font-bold border"
                            style={
                              slot === selectedSlot
                                ? { background: "#173A2E", borderColor: "#173A2E", color: "#FFFFFF" }
                                : { background: "#F5F9FE", borderColor: "#C9DCF5", color: "#173A2E" }
                            }
                          >
                            <Clock size={13} /> {slot}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {price > 0 ? (
                    <p className="text-sm font-bold" style={{ color: "#173A2E" }}>
                      Precio: {formatCurrency(price)}
                      <span className="font-medium" style={{ color: "#5F7D72" }}> (se coordina el pago con el organizador)</span>
                    </p>
                  ) : null}

                  <div className="flex flex-col gap-3">
                    <input
                      value={playerName}
                      onChange={(event) => setPlayerName(event.target.value)}
                      placeholder="Tu nombre"
                      className="px-3 py-2.5 rounded-xl border text-sm"
                      style={{ borderColor: "#C9DCF5" }}
                    />
                    <input
                      value={playerPhone}
                      onChange={(event) => setPlayerPhone(event.target.value)}
                      placeholder="Tu teléfono"
                      className="px-3 py-2.5 rounded-xl border text-sm"
                      style={{ borderColor: "#C9DCF5" }}
                    />
                  </div>

                  {submitError ? (
                    <p className="text-sm font-bold" style={{ color: "#B24343" }}>{submitError}</p>
                  ) : null}

                  <button
                    onClick={handleSubmit}
                    disabled={submitting}
                    className="w-full py-3 rounded-xl text-sm font-black text-white disabled:opacity-60"
                    style={{ background: "#2F6FCF" }}
                  >
                    {submitting ? "Reservando..." : "Reservar turno"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
