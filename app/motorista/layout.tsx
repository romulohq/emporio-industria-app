import type { Metadata, Viewport } from "next";
import { appColor } from "@/lib/logistics/driver-session";

export const metadata: Metadata = {
  title: "Motorista Fábrica App",
  description: "Rota do dia e entregas dos motoristas",
  manifest: "/motorista/manifest.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Motorista", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export async function generateViewport(): Promise<Viewport> {
  // sem zoom por toque duplo ou por foco em campo, e a tela vai até as bordas (entalhe e barra inferior do iPhone)
  return { themeColor: await appColor(), width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover" };
}

// Só vale enquanto o app do motorista está aberto (o <style> sai da página junto com ele).
const APP_CSS = `
html { -webkit-text-size-adjust: 100%; overscroll-behavior: none; background: #f4f6fb; }
body { background: #f4f6fb; }
.motorista-app, .motorista-app * { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.motorista-app { -webkit-user-select: none; user-select: none; }
.motorista-app input { -webkit-user-select: text; user-select: text; }
/* Celular aberto em "versão para computador": a página fica com ~980px e tudo encolhe. Aqui a escala volta
   ao tamanho de um celular (1rem = largura / 24,4, como em uma tela de 390px). */
@media (pointer: coarse) and (min-width: 600px) and (max-width: 1100px) {
  html { font-size: calc(100vw / 24.4); }
}
`;

export default function MotoristaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="motorista-app min-h-dvh w-full bg-[#f4f6fb] text-neutral-900">
      <style>{APP_CSS}</style>
      <div className="mx-auto min-h-dvh w-full max-w-md bg-[#f4f6fb] pb-[env(safe-area-inset-bottom)]">{children}</div>
    </div>
  );
}
