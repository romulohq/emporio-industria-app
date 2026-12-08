import { appColor } from "@/lib/logistics/driver-session";

export const dynamic = "force-dynamic";

export async function GET() {
  const color = await appColor();
  return Response.json(
    {
      name: "Motorista Fábrica App",
      short_name: "Motorista",
      description: "Rota do dia e entregas dos motoristas",
      start_url: "/motorista",
      scope: "/motorista",
      display: "standalone",
      background_color: "#f4f6fb",
      theme_color: color,
      icons: [{ src: "/icon.png", sizes: "256x256", type: "image/png" }],
    },
    { headers: { "Content-Type": "application/manifest+json" } }
  );
}
