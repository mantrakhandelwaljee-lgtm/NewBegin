"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/**
 * Renders a QR code locally — no image service, no network. The SVG is generated in
 * the browser so a guest never sends the trip URL to a third party to get a picture.
 */
export default function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    QRCode.toString(value, {
      type: "svg",
      margin: 1,
      width: size,
      errorCorrectionLevel: "M",
      color: { dark: "#12100e", light: "#fffdf9" },
    })
      .then((markup) => {
        if (alive) setSvg(markup);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [value, size]);

  if (failed) {
    return <p className="tiny muted">Could not draw the QR code — copy the link instead.</p>;
  }

  return (
    <div className="qr-box" style={{ width: size, height: size }} aria-label="QR code for this trip">
      {svg ? (
        <div className="qr-svg" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className="qr-skeleton" aria-hidden />
      )}
    </div>
  );
}
