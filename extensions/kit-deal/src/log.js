// A run's logs are limited to 1 kB, and a configuration can be any length.
const MOST_CHARACTERS = 600;

/**
 * Logs the configuration a run read, and whether it was used.
 * @param {unknown} config
 * @param {import("./config").Settings | null} settings
 */
export function logConfig(config, settings) {
  const text = String(JSON.stringify(config));
  console.error(
    `${settings ? "Deal on" : "Deal off, bad configuration"}: ${text.slice(0, MOST_CHARACTERS)}`,
  );
}
