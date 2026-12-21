/**
 * Interruptores de medios. Cuando subas los archivos a /public, pon la ruta aquí.
 * Si un valor es `null`, el sitio usa la fotografía real recortada con movimiento sutil.
 */
export const media = {
  heroVideo: null as string | null, // "/videos/hero.mp4"
  ritualVideos: ["/videos/ritual-1.mp4", "/videos/ritual-2.mp4", null] as (string | null)[], // ritual-2.mp4, ritual-3.mp4 cuando existan
  appVerticalVideo: null as string | null, // "/videos/app-vertical.mp4"
  portalVideo: null as string | null, // "/videos/portal.mp4"
  /**
   * Secuencia de imágenes para el portal (se dibuja en <canvas> con el scroll).
   * Ej.: { path: "/sequences/smash-doble/frame_", frames: 120, pad: 3, ext: "webp" }
   * → /sequences/smash-doble/frame_001.webp … frame_120.webp
   */
  portalSequence: null as null | { path: string; frames: number; pad: number; ext: string },
};
