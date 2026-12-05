import { NextResponse } from "next/server";

// Archivo de verificacion de App Links (Android). Fingerprints reales de
// Play Console -> Integridad de la app -> Firma de la app -> "Huella
// digital del certificado SHA-256" (Play App Signing re-firma el APK final
// con SU PROPIA clave, distinta de la que usa EAS para el upload). Se
// incluyen ambas claves (clasica + poscuantica) para cubrir cualquier
// dispositivo que verifique contra una u otra. Actualizar este archivo no
// necesita un build nuevo: Android lo vuelve a pedir cuando corresponda.
export async function GET() {
  return NextResponse.json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "com.padelnexo.app",
        sha256_cert_fingerprints: [
          "E3:BE:9F:57:05:A0:0D:8C:4C:5B:B0:F7:5B:55:A7:FB:2E:C6:D2:8E:F9:E2:9D:1A:2D:18:EA:D3:66:4C:C3:2E",
          "C6:07:B5:79:8C:74:7F:5F:8A:84:75:B5:7C:3E:BA:98:4C:F4:7D:E7:95:A6:33:62:BB:43:B9:45:88:3E:45:52",
        ],
      },
    },
  ]);
}
