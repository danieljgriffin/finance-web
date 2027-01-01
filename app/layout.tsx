import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import "./globals.css";
import Providers from "./providers";
import { Navigation } from "@/components/Navigation";
import { sessionCookie, usesLocalAccess, validWebSession } from "@/lib/webAccess";

export const metadata: Metadata = {
  title: "WORTH",
  description: "Your investments, net worth and financial goals",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#081321", viewportFit: "cover" };
export const dynamic = 'force-dynamic';

export default async function RootLayout({children}: {children: React.ReactNode}) {
  // This is a display hint only. The phone uses the same sign-in as the website.
  const phone = (await headers()).get('user-agent')?.includes('WorthPhone') ?? false;
  const session = (await cookies()).get(sessionCookie)?.value;
  // Only send the expiry time to the browser. Never expose the session value.
  const expires = !usesLocalAccess() && session && validWebSession(session)
    ? Number(session.split('.')[0]) * 1000 : null;
  return (
    <html lang="en-GB" className="dark">
      <body className={phone ? "antialiased worth-phone" : "antialiased"}>
        <Providers expires={expires}>
          <Navigation phone={phone} showSignOut={!usesLocalAccess()} />
          <main id="content" className="worth-content">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
