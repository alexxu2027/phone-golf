// Explains a shot in words: how cleanly it was struck, and what sent it where it went.

/** 0 for a badly twisted strike, 1 for a clean one. Drives the sound. */
export const strikeQuality = ({ face, path }) => Math.max(0, 1 - Math.abs(face - path) / 10);
