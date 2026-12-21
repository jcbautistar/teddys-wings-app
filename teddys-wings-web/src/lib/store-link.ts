"use client";
import { useSyncExternalStore } from "react";
import { links } from "@/config/links";

const noop = () => () => {};
const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

/** Enlace de descarga según el dispositivo: Apple → App Store; el resto → Google Play. */
export function useStoreLink() {
  return useSyncExternalStore(
    noop,
    () => (isApple() ? links.appStore : links.googlePlay),
    () => links.appStore,
  );
}
