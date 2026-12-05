import type { Metadata } from "next";
import { Trophy, Smartphone, Apple } from "lucide-react";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/appStoreLinks";

const title = "Te invitaron a PadelNexo";
const description = "Descargá la app PadelNexo para organizar y jugar partidos de padel.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    siteName: "PadelNexo",
    locale: "es_AR",
    type: "website",
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
};

// Invitacion generica a la app (sin liga ni torneo puntual), pensada para
// compartirse desde la seccion Jugadores. Si el celular tiene Universal
// Links/App Links configurados y la app instalada, el sistema operativo
// intercepta este mismo link ANTES de que esta pagina llegue a mostrarse, y
// abre la app directo. Mismo patron visual que app/invitar/[leagueId].
export default function InvitarAppPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: "#F5F9FE" }}>
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2 mb-5">
          <Trophy size={22} style={{ color: "#2F6FCF" }} />
          <span className="font-black text-lg" style={{ color: "#173A2E" }}>PadelNexo</span>
        </div>

        <div className="rounded-[22px] shadow-sm border p-8 text-center" style={{ background: "#FFFFFF", borderColor: "#C9DCF5" }}>
          <div className="flex flex-col items-center gap-3">
            <p className="text-sm font-bold" style={{ color: "#5F7D72" }}>Te invitaron a usar</p>
            <h1 className="font-black text-xl leading-tight" style={{ color: "#173A2E" }}>PadelNexo</h1>
            <p className="text-sm" style={{ color: "#5F7D72" }}>
              Descargá la app para organizar y jugar partidos de padel.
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
        </div>
      </div>
    </div>
  );
}
