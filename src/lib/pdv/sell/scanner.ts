type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

type DetectorCtor = {
  new (options?: { formats: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

export const detectorCtor = () =>
  typeof window !== "undefined" && "BarcodeDetector" in window
    ? (window as Window & { BarcodeDetector: DetectorCtor }).BarcodeDetector
    : undefined;

export const canScanWithCamera = () =>
  detectorCtor() !== undefined &&
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices?.getUserMedia === "function";
