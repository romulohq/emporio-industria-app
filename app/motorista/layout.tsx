import type { Metadata, Viewport } from "next";
import { appColor } from "@/lib/logistics/driver-session";

export const metadata: Metadata = {
  title: "Fabri Motorista",
  description: "Rota do dia e entregas dos motoristas",
  manifest: "/motorista/manifest.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Motorista", statusBarStyle: "black-translucent" },
};

export async function generateViewport(): Promise<Viewport> {
  return { themeColor: await appColor(), width: "device-width", initialScale: 1 };
}

export default function MotoristaLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto min-h-dvh w-full max-w-md bg-[#f4f6fb] text-neutral-900 shadow-sm">{children}</div>;
}
