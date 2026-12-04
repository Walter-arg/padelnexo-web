import { NextResponse } from "next/server";

// Archivo de verificacion de Universal Links (iOS). Tiene que servirse SIN
// extension, en texto plano/JSON, desde la raiz del dominio, sobre HTTPS y
// sin redirects - por eso es un route handler explicito en vez de un
// archivo estatico (asi controlamos el Content-Type).
// Team ID + Bundle ID confirmados en el build de EAS (Apple Team
// ZYX34PT4H4, com.padelnexo.app).
export async function GET() {
  return NextResponse.json({
    applinks: {
      apps: [],
      details: [
        {
          appID: "ZYX34PT4H4.com.padelnexo.app",
          paths: ["/liga/*", "/invitar/*"],
        },
      ],
    },
  });
}
