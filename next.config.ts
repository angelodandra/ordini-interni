import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // solo per il server di sviluppo: permette di aprire l'app dal telefono in rete locale
  allowedDevOrigins: ["192.168.1.25"],
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
