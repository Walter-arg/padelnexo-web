import { redirect } from "next/navigation";

// El link publico de ligas se unifico en /liga/[leagueId] (inscripcion +
// seguimiento, punto 11). Esta ruta se mantiene solo para no romper links
// ya compartidos antes de ese cambio.
export default async function LegacyInscripcionLigaPage({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}) {
  const { leagueId } = await params;
  redirect(`/liga/${leagueId}`);
}
