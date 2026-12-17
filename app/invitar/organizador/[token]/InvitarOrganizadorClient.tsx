"use client";

import { Rocket, Smartphone, Apple } from "lucide-react";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/appStoreLinks";

// Pagina de acceso de una cuenta de organizador "de prueba" (ver
// adminActions.createProvisionalOrganizer en functions/): no pide nada ni
// llama a ningun backend. Si el celular tiene Universal Links/App Links
// configurados y la app instalada, el sistema operativo intercepta este
// mismo link ANTES de que esta pagina llegue a mostrarse, y la app loguea
// directo sin pedir email ni contraseña (ver App.js,
// navigateFromProvisionalLoginUrl). Esta pagina solo se ve si todavia no
// tiene la app instalada. Mismo patron que /invitar/turno y /invitar/torneo.
export default function InvitarOrganizadorClient() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: "#F6FBF8" }}>
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2 mb-5">
          <Rocket size={22} style={{ color: "#0B8457" }} />
          <span className="font-black text-lg" style={{ color: "#173A2E" }}>PadelNexo</span>
        </div>

        <div className="rounded-[22px] shadow-sm border p-8 text-center" style={{ background: "#FFFFFF", borderColor: "#CFE7DC" }}>
          <div className="flex flex-col items-center gap-3">
            <p className="text-sm font-bold" style={{ color: "#5F7D72" }}>
              Te invitamos a probar PadelNexo como organizador
            </p>
            <h1 className="font-black text-xl leading-tight" style={{ color: "#173A2E" }}>
              Tu cuenta ya está lista
            </h1>
            <p className="text-sm" style={{ color: "#5F7D72" }}>
              Descargá la app PadelNexo para entrar directo, ya con tu complejo cargado.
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
