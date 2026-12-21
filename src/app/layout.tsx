import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaRegister from "@/components/PwaRegister";
import WeglotTranslation from "@/components/WeglotTranslation";

export const metadata: Metadata = {
  title: "Insumos · Gestión de centros",
  description: "Gestión de centros de trabajo, operarios y formularios.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Insumos" }
};

export const viewport: Viewport = {
  themeColor: "#14532d",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const weglotKey = (process.env.WEGLOT_API_KEY ?? "").trim();
  return (
    <html lang="es">
      <body>
        {children}
        <PwaRegister />
        {weglotKey ? <WeglotTranslation apiKey={weglotKey} /> : null}
      </body>
    </html>
  );
}
