"use client";

import { useEffect, useState } from "react";
import { Trophy, Loader2, AlertCircle, Smartphone, Apple } from "lucide-react";
import { fetchPublicTournamentInfo, type PublicTournamentInfo } from "@/lib/publicRegistration";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/appStoreLinks";

// Pagina de "invitacion a la app" para torneos (distinta del link de
// inscripcion /inscripcion/[tournamentId]): no tiene formulario, su unico
// proposito es que alguien sin la app la descargue. Si el celular tiene
// Universal Links/App Links configurados y la app instalada, el sistema
// operativo intercepta este mismo link ANTES de que esta pagina llegue a
// mostrarse, y abre la app directo en la pantalla de inscripcion a este
// torneo. Mismo patron que app/invitar/[leagueId].
export default function InvitarTorneoClient({ tournamentId }: { tournamentId: string }) {
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<PublicTournamentInfo | null>(null);

  useEffect(() => {
    if (!tournamentId) return;
    (async () => {
      try {
        setLoading(true);
        const data = await fetchPublicTournamentInfo(tournamentId);
        setInfo(data);
      } catch {
        setInfo(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [tournamentId]);

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: "#F5F9FE" }}>
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2 mb-5">
          <Trophy size={22} style={{ color: "#2F6FCF" }} />
          <span className="font-black text-lg" style={{ color: "#173A2E" }}>PadelNexo</span>
        </div>

        <div className="rounded-[22px] shadow-sm border p-8 text-center" style={{ background: "#FFFFFF", borderColor: "#C9DCF5" }}>
          {loading ? (
            <div className="flex flex-col items-center py-6 gap-3">
              <Loader2 size={28} className="animate-spin" style={{ color: "#2F6FCF" }} />
            </div>
          ) : !info ? (
            <div className="flex flex-col items-center py-6 gap-3">
              <AlertCircle size={28} style={{ color: "#B24343" }} />
              <p className="text-sm font-bold" style={{ color: "#173A2E" }}>No encontramos este torneo.</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <p className="text-sm font-bold" style={{ color: "#5F7D72" }}>Te invitaron a jugar en</p>
              <h1 className="font-black text-xl leading-tight" style={{ color: "#173A2E" }}>{info.name}</h1>
              <p className="text-sm" style={{ color: "#5F7D72" }}>
                Descargá la app PadelNexo para anotarte.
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
              <p className="text-xs mt-2" style={{ color: "#9BB8AE" }}>
                ¿Ya tenés la app? Abrí este mismo link desde el celular con la app instalada.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
