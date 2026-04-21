import { useEffect, useState } from "react";
import { LUVA_LOGO } from "../lib/api";

// Fetches the logo once and converts it to a base64 data URI so html2canvas
// can render it without CORS issues when generating the PDF.
export function useLogoDataUrl() {
  const [dataUrl, setDataUrl] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(LUVA_LOGO, { mode: "cors" });
        const blob = await res.blob();
        const reader = new FileReader();
        reader.onloadend = () => {
          if (!cancelled) setDataUrl(reader.result);
        };
        reader.readAsDataURL(blob);
      } catch (_) {
        // Fallback to the remote URL; preview still works, PDF may miss the logo.
        if (!cancelled) setDataUrl(LUVA_LOGO);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return dataUrl || LUVA_LOGO;
}
