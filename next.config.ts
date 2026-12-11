import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // o pdfjs lê o PDF do ERP no servidor; fica fora do empacotamento (carrega do node_modules)
  serverExternalPackages: ["pdfjs-dist"],
  // endereços antigos dos Pedidos Osório (antes das abas por marca) levam para a aba do Empório Café, onde ficaram os pedidos que já existiam
  async redirects() {
    return [
      { source: "/pedidos-osorio/dia", destination: "/pedidos-osorio/cafe/dia", permanent: false },
      { source: "/pedidos-osorio/dia/:path*", destination: "/pedidos-osorio/cafe/dia/:path*", permanent: false },
      { source: "/pedidos-osorio/respostas", destination: "/pedidos-osorio/cafe/respostas", permanent: false },
    ];
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
