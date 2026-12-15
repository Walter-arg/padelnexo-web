import type { Metadata } from "next";
import ReservarTurnoClient from "./ReservarTurnoClient";

const GET_PUBLIC_TURNO_COMPLEX_INFO_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/getPublicTurnoComplexInfo";

async function fetchComplexMeta(organizerId: string, complexKey: string) {
  try {
    const params = new URLSearchParams({ organizerId, complexKey });
    const response = await fetch(`${GET_PUBLIC_TURNO_COMPLEX_INFO_URL}?${params.toString()}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ organizerId: string; complexKey: string }>;
}): Promise<Metadata> {
  const { organizerId, complexKey } = await params;
  const data = await fetchComplexMeta(organizerId, complexKey);
  const complexName = data?.name || "un complejo";
  const title = `Reservar turno en ${complexName} - PadelNexo`;
  const description = `Reservá tu turno en "${complexName}" sin descargar la app.`;

  return {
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
}

export default async function ReservarTurnoPage({
  params,
}: {
  params: Promise<{ organizerId: string; complexKey: string }>;
}) {
  const { organizerId, complexKey } = await params;
  return <ReservarTurnoClient organizerId={organizerId} complexKey={complexKey} />;
}
