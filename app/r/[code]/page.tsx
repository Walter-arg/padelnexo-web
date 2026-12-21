import { notFound, redirect } from "next/navigation";

const RESOLVE_TURNO_SHORT_LINK_URL =
  "https://southamerica-east1-padelnexo-7e4d5.cloudfunctions.net/resolveTurnoShortLink";

async function resolveShortLink(code: string) {
  try {
    const params = new URLSearchParams({ code });
    const response = await fetch(`${RESOLVE_TURNO_SHORT_LINK_URL}?${params.toString()}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!response.ok) return null;

    const data = await response.json();
    if (!data?.organizerId || !data?.complexKey) return null;

    return { organizerId: data.organizerId as string, complexKey: data.complexKey as string };
  } catch {
    return null;
  }
}

export default async function TurnoShortLinkPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const target = await resolveShortLink(code);

  if (!target) {
    notFound();
  }

  redirect(`/reservar-turno/${target.organizerId}/${target.complexKey}`);
}
