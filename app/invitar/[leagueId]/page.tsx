import type { Metadata } from "next";
import InvitarClient from "./InvitarClient";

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
  const leagueName = data?.nombre || "una liga";
  const title = `Te invitaron a ${leagueName} - PadelNexo`;
  const description = `Descargá la app PadelNexo para jugar en la liga "${leagueName}".`;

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

export default async function InvitarPage({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}) {
  const { leagueId } = await params;
  return <InvitarClient leagueId={leagueId} />;
}
