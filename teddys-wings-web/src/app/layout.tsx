import type { Metadata, Viewport } from "next";
import { Anton, Plus_Jakarta_Sans } from "next/font/google";
import SmoothScroll from "@/components/SmoothScroll";
import "./globals.css";

const anton = Anton({
  variable: "--font-anton",
  weight: "400",
  subsets: ["latin"],
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.teddyswings.com"),
  title: "Teddy's Wings — Smash burgers, alitas y 22 salsas | Descarga la App",
  description:
    "Smash burgers al momento, alitas y boneless con 22 salsas de la casa y malteadas épicas. Descarga la App oficial de Teddy's Wings, suma puntos en cada visita y canjéalos.",
  icons: { icon: "/brand/icon.png", apple: "/brand/icon.png" },
  openGraph: {
    title: "Teddy's Wings — Hecha para obsesionarte",
    description: "Smash burgers, 22 salsas y puntos en cada visita con la App oficial.",
    images: ["/products/smash-teddy.webp"],
    locale: "es_MX",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#140D08",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className={`${anton.variable} ${jakarta.variable} antialiased`}>
      <body>
        <a
          href="#main"
          className="fixed left-4 top-4 z-[100] -translate-y-24 rounded-full bg-honey px-5 py-3 text-sm font-semibold text-espresso transition-transform duration-200 focus:translate-y-0"
        >
          Saltar al contenido
        </a>
        <SmoothScroll>{children}</SmoothScroll>
      </body>
    </html>
  );
}
