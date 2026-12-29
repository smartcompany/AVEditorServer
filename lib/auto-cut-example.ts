/**
 * What the app's auto cut page plays before the user adds files: a finished
 * video without any colour look or effect (the app puts those of the tapped
 * theme on it), and moments of it for the theme tiles. The files are in
 * public/auto-cut. To change them, replace the files and raise the number, or
 * phones keep the old ones.
 */
export const AUTO_CUT_EXAMPLE_VERSION = 2;

const PICTURES = 6;

const url = (file: string) => `/auto-cut/${file}?v=${AUTO_CUT_EXAMPLE_VERSION}`;

export const AUTO_CUT_EXAMPLE = {
  video: url("example.mp4"),
  pictures: Array.from({ length: PICTURES }, (_, i) => url(`example-${i + 1}.jpg`)),
};
