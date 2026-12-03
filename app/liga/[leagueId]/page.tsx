import type { Metadata } from "next";
import LigaClient from "./LigaClient";

const GET_PUBLIC_LEAGUE_INFO_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/getPublicLeagueInfo";

async function fetchLeagueMeta(leagueId: string) {
  try {
    const params = new URLSearchParams({ leagueId });
    const response = await fetch(`${GET_PUBLIC_LEAGUE_INFO_URL}?${params.toString()}`, {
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
  params: Promise<{ leagueId: string }>;
}): Promise<Metadata> {
  const { leagueId } = await params;
  const data = await fetchLeagueMeta(leagueId);
  const leagueName = data?.nombre || "esta liga";
  const venueLabel = data?.venueName || data?.organizerName || "";
  const title = `${leagueName}${venueLabel ? ` · ${venueLabel}` : ""} - PadelNexo`;
  const description = venueLabel
    ? `Liga de pádel "${leagueName}", organizada por ${venueLabel}. Inscribite o seguí las posiciones y el fixture.`
    : `Liga de pádel "${leagueName}". Inscribite o seguí las posiciones y el fixture.`;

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

export default async function PublicLeaguePage({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}) {
  const { leagueId } = await params;
  return <LigaClient leagueId={leagueId} />;
}
