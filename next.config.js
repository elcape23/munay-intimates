/** @type {import('next').NextConfig} */
const styleHeaders = [
  {
    key: "Access-Control-Allow-Origin",
    value: "*",
  },
];
const nextConfig = {
  // Añadimos esta configuración para las imágenes
  images: {
    // Las imágenes se piden directo a Shopify (ver src/lib/image-loader.ts)
    // en lugar de pasar por el optimizador de Vercel
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.shopify.com",
        port: "",
        pathname: "/s/files/**",
      },
    ],
  },
  webpack(config) {
    const fileLoaderRule = config.module?.rules.find(
      (rule) =>
        typeof rule === "object" &&
        rule !== null &&
        rule.test instanceof RegExp &&
        rule.test.test?.(".svg")
    );

    if (fileLoaderRule) fileLoaderRule.exclude = /\.svg$/i;

    config.module?.rules.unshift({
      test: /\.svg$/i,
      issuer: /\.[jt]sx?$/,
      use: ["@svgr/webpack"],
    });

    return config;
  },
  async headers() {
    return [
      {
        source: "/_next/static/:path*",
        headers: styleHeaders,
      },
      {
        source: "/:path*.css",
        headers: styleHeaders,
      },
    ];
  },
};

module.exports = nextConfig;
