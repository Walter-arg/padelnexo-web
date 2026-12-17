import type { Metadata } from "next";
import InvitarOrganizadorClient from "./InvitarOrganizadorClient";

export const metadata: Metadata = {
  title: "Te invitamos a probar PadelNexo - PadelNexo",
  description: "Descargá la app PadelNexo para entrar directo a tu cuenta de organizador de prueba.",
  openGraph: {
    title: "Te invitamos a probar PadelNexo",
    description: "Descargá la app PadelNexo para entrar directo a tu cuenta de organizador de prueba.",
    siteName: "PadelNexo",
    locale: "es_AR",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Te invitamos a probar PadelNexo",
    description: "Descargá la app PadelNexo para entrar directo a tu cuenta de organizador de prueba.",
  },
};

export default function InvitarOrganizadorPage() {
  return <InvitarOrganizadorClient />;
}
