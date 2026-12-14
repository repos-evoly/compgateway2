
// To build for uat server at 10.3.3.11 
// import createNextIntlPlugin from "next-intl/plugin";

//   const BASE_PATH = "/Companygw";
//   const withNextIntl = createNextIntlPlugin("./i18n.ts");

//   /** @type {import("next").NextConfig} */
//   const nextConfig = {
//     basePath: BASE_PATH,
//     assetPrefix: BASE_PATH,

//     webpack(config) {
//       config.resolve = config.resolve || {};
//       config.resolve.alias = {
//         ...(config.resolve.alias || {}),
//         canvas: false,
//       };
//       return config;
//     },
//   };

//   export default withNextIntl(nextConfig);





// to build for the live server at https://companygw.com/Companygw
import createNextIntlPlugin from 'next-intl/plugin';

const BASE_PATH = (process.env.NEXT_PUBLIC_APP_BASE_PATH ?? '/Companygw').trim().replace(/\/+$/, '');

const withNextIntl = createNextIntlPlugin('./i18n.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // A blank base path serves the app at the root of the production hostname.
  basePath: BASE_PATH,
  assetPrefix: BASE_PATH,

  // Put the production build in a folder named "Companygw" (instead of .next)
  // This lets you copy that folder to the server as your build output.
  distDir: 'Companygw',

  // Optional niceties
  reactStrictMode: true,
  experimental: {
    sri: { algorithm: 'sha384' },
  },
  crossOrigin: 'anonymous',
  output: 'standalone',
  images: {
    unoptimized: true,
  },
  trailingSlash: false,

  env: {
    NEXT_PUBLIC_APP_BASE_PATH: BASE_PATH,
  },

  // Webpack tweaks
  webpack(config) {
    // Stub the optional Node-only dependency that pdfjs-dist tries to require
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      canvas: false, // pretend the 'canvas' module is empty
    };
    return config;
  },
};

export default withNextIntl(nextConfig);
