import { AuthProvider } from "../lib/auth";
import { ToastProvider } from "../components/ToastProvider";
import Nav from "../components/Nav";
import "./globals.css";

export const metadata = {
  title: "SIMTRACE® — Global Device Security System",
  description: "SIMTRACE helps individuals, families and authorised organisations register, identify, secure, locate and coordinate recovery of mobile devices.",
  keywords: "SIMTRACE, device security, IMEI scanner, lost phone, stolen device, device recovery",
};

export const viewport = {
  width: "device-width" as const,
  initialScale: 1,
};

interface RootLayoutProps {
  children: React.ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
        <link rel="icon" type="image/svg+xml" href="/logo.svg" />
      </head>
      <body>
        <AuthProvider>
          <ToastProvider>
            <Nav />
            <main>{children}</main>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
