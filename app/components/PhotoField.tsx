"use client";

import { useState } from "react";
import { Field } from "./ui";

type PhotoDraft = string | null | undefined;

async function preparePhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15_000_000) {
    throw new Error("Choose a JPEG, PNG or WebP under 15 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const factor = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * factor));
    canvas.height = Math.max(1, Math.round(bitmap.height * factor));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare this image.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally {
    bitmap.close();
  }
}

export function PhotoImage({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return <img key={src} src={src} alt={alt} className={className} loading="lazy" decoding="async"
    onError={(event) => { event.currentTarget.hidden = true; }} />;
}

export default function PhotoField({ id, label, current, sample, value, onChange, preparing, onPreparing, disabled }: {
  id: string;
  label: string;
  current?: string;
  sample?: string;
  value: PhotoDraft;
  onChange: (value: PhotoDraft) => void;
  preparing: boolean;
  onPreparing: (preparing: boolean) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState("");
  const src = value === undefined ? current ?? sample : value ? `data:image/jpeg;base64,${value}` : sample;
  return (
    <Field label={label} htmlFor={id} hint="JPEG, PNG or WebP up to 15 MB. Visible to trip members.">
      {src ? <PhotoImage src={src} alt={!current && value == null ? "Sample place illustration" : label} className="photo-edit-preview" /> : null}
      <input id={id} aria-describedby={`${id}-hint`} className="input photo-picker" type="file" accept="image/jpeg,image/png,image/webp"
        disabled={disabled || preparing} onChange={async (event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          onPreparing(true);
          setError("");
          try { onChange(await preparePhoto(file)); }
          catch { setError("Could not prepare the image. Choose a JPEG, PNG or WebP under 15 MB."); }
          finally { onPreparing(false); }
        }} />
      {preparing ? <p role="status" className="tiny muted">Preparing image…</p> : null}
      {error ? <p role="alert" className="small">{error}</p> : null}
      {(value || (current && value === undefined)) ? <button type="button" className="btn btn-sm"
        disabled={disabled || preparing} onClick={() => { onChange(current ? null : undefined); setError(""); }}>Remove image</button> : null}
    </Field>
  );
}
