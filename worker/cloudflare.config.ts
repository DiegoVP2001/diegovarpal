// Plain objects, the same shape as the helpers in cf/config, so nothing else has to be installed.
export default {
  worker: {
    name: "diegovarpal-contact",
    entrypoint: "./src/index.js",
    compatibilityDate: "2026-12-01",
    domains: ["contact.diegovarpal.com"],
    workersDev: false,
    previewUrls: false,
    env: {
      EMAIL: {
        type: "send-email",
        destinationAddress: "diego010427@gmail.com",
        allowedSenderAddresses: ["contacto@diegovarpal.com"],
      },
      DB: { type: "d1", name: "diegovarpal-contact", id: "d3db561b-530f-4b76-8440-9fb97d1b6d68" },
      TURNSTILE_SECRET: { type: "secret" },
      // Shared with the site (Vercel variable of the same name), so only the site can note visits.
      VISIT_KEY: { type: "secret" },
      // Read-only key for the weekly copy of the visit log (GitHub secret in the private repo).
      VISIT_READ_KEY: { type: "secret" },
      TO_EMAIL: { type: "text", value: "diego010427@gmail.com" },
      FROM_EMAIL: { type: "text", value: "contacto@diegovarpal.com" },
      // Agents without the page: change to "false" and deploy again to close it.
      AGENT_ENABLED: { type: "text", value: "true" },
      AGENT_DAILY_LIMIT: { type: "text", value: "8" },
      ALLOWED_ORIGINS: { type: "text", value: "https://diegovarpal.com,https://diegovarpal-git-dev-diegovp2001.vercel.app" },
    },
  },
};
