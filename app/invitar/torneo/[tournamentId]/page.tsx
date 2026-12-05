import type { Metadata } from "next";
import InvitarTorneoClient from "./InvitarTorneoClient";

const GET_PUBLIC_TOURNAMENT_INFO_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/getPublicTournamentInfo";

async function fetchTournamentMeta(tournamentId: string) {
  try {
    const params = new URLSearchParams({ tournamentId });
    const response = await fetch(`${GET_PUBLIC_TOURNAMENT_INFO_URL}?${params.toString()}`, {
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
  params: Promise<{ tournamentId: string }>;
}): Promise<Metadata> {
  const { tournamentId } = await params;
  const data = await fetchTournamentMeta(tournamentId);
  const tournamentName = data?.name || "un torneo";
  const title = `Te invitaron a ${tournamentName} - PadelNexo`;
  const description = `Descargá la app PadelNexo para jugar en el torneo "${tournamentName}".`;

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

export default async function InvitarTorneoPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return <InvitarTorneoClient tournamentId={tournamentId} />;
}
