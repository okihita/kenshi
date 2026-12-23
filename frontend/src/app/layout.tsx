import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { ToastProvider } from "@/components/toast";

// Runs before hydration/paint so a persisted collapsed sidebar never flashes
// wide on refresh. AppShell clears these attributes once React takes over.
const SIDEBAR_BOOTSTRAP_SCRIPT = `(function(){try{if(window.localStorage.getItem("kenshi.sidebar.collapsed")==="1"){var d=document.documentElement;d.setAttribute("data-sidebar-collapsed","1");d.setAttribute("data-sidebar-booting","1");}}catch(e){}})();`;

// One superfamily (IBM Plex Sans + Mono) — a single, institutional voice for
// headings, UI, money figures and reference codes.
const plexSans = IBM_Plex_Sans({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Buku besar AI untuk bisnis kecil",
  description:
    "Lini produksi back-office AI: dokumen masuk ke AI Box, agen menyusun jurnal dengan sumber dan tingkat keyakinan, Anda menyetujui, buku besar menyimpan sisanya.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        {/* Inline (not next/script) so it executes during HTML parse, before paint. */}
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOTSTRAP_SCRIPT }} />
        <ToastProvider>
          <AppShell>{children}</AppShell>
        </ToastProvider>
      </body>
    </html>
  );
}
