"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/**
 * Renders a QR code locally — no image service, no network. Rendered to a data URL
 * image in the browser so invite URLs never leave the client or rely on raw HTML injection.
 */
export default function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    QRCode.toDataURL(value, {
      margin: 1,
      width: size,
      errorCorrectionLevel: "M",
      color: { dark: "#12100e", light: "#fffdf9" },
    })
      .then((url) => {
        if (alive) setDataUrl(url);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [value, size]);

  if (failed) {
    return (
      <p className="tiny muted" role="status">
        Could not draw the QR code — copy the link instead.
      </p>
    );
  }

  return (
    <div className="qr-box" style={{ width: size, height: size }}>
      {dataUrl ? (
        <img
          src={dataUrl}
          alt="QR code to join this trip"
          width={size}
          height={size}
          className="qr-svg"
        />
      ) : (
        <div className="qr-skeleton" aria-hidden />
      )}
    </div>
  );
}
