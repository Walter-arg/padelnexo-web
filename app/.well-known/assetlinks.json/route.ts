import { NextResponse } from "next/server";

// Archivo de verificacion de App Links (Android). PENDIENTE: el fingerprint
// de abajo es un placeholder - hay que reemplazarlo por el SHA-256 real del
// certificado de firma de la app (Play Console -> Integridad de la app ->
// Firma de la app -> "Huella digital del certificado SHA-256", porque Play
// App Signing re-firma el APK final con SU PROPIA clave, distinta de la que
// usa EAS para el upload). Actualizar este archivo no necesita un build
// nuevo: Android lo vuelve a pedir cuando corresponda.
export async function GET() {
  return NextResponse.json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "com.padelnexo.app",
        sha256_cert_fingerprints: ["PENDIENTE_REEMPLAZAR_CON_EL_SHA256_REAL_DE_PLAY_CONSOLE"],
      },
    },
  ]);
}
