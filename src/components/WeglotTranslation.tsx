"use client";

import Script from "next/script";

declare global {
  interface Window {
    Weglot?: {
      initialize: (options: Record<string, unknown>) => void;
    };
  }
}

/**
 * Weglot translation script (official JavaScript integration).
 * The language button is placed in the #weglot-slot box.
 */
export default function WeglotTranslation({ apiKey }: { apiKey: string }) {
  return (
    <>
      <div id="weglot-slot" className="weglot-slot" aria-label="Selector de idioma" />
      <Script
        id="weglot"
        src="https://cdn.weglot.com/weglot.min.js"
        strategy="afterInteractive"
        onLoad={() => {
          try {
            window.Weglot?.initialize({
              api_key: apiKey,
              cache: true,
              switchers: [
                {
                  style: {
                    full_name: false,
                    with_name: true,
                    is_dropdown: true,
                    with_flags: true,
                    flag_type: "circle",
                    invert_flags: false
                  },
                  location: { target: "#weglot-slot", sibling: null }
                }
              ]
            });
          } catch {
            // If Weglot cannot start, the app stays in Spanish.
          }
        }}
      />
    </>
  );
}
