import type { Metadata } from "next";
import InvitarTurnoClient from "./InvitarTurnoClient";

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
  const title = `Te invitaron a reservar en ${complexName} - PadelNexo`;
  const description = `Descargá la app PadelNexo para reservar tu turno en "${complexName}".`;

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

export default async function InvitarTurnoPage({
  params,
}: {
  params: Promise<{ organizerId: string; complexKey: string }>;
}) {
  const { organizerId, complexKey } = await params;
  return <InvitarTurnoClient organizerId={organizerId} complexKey={complexKey} />;
}
