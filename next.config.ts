import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [{source:'/:path*', headers: [
      {key:'Content-Security-Policy', value:"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"},
      {key:'Referrer-Policy', value:'same-origin'},
      {key:'X-Content-Type-Options', value:'nosniff'},
      {key:'X-Robots-Tag', value:'noindex, nofollow'},
    ]}];
  },
};

export default nextConfig;
