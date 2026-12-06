import type { Metadata } from "next";
import "./globals.css";
import { AppProvider } from "@/components/AppProvider";

export const metadata: Metadata = {
  title: "Lõi Operations MVP",
  description: "Vận hành soạn hàng, lấy hàng, đem về và điều phối Lõi (Bản Demo)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="h-full overflow-hidden antialiased">
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}

