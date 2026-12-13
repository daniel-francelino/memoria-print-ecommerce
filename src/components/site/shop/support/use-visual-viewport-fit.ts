import { useEffect, type RefObject } from "react";

const KEYBOARD_RATIO = 0.85;
const CHROME_PX = 16;

export function useVisualViewportFit(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = ref.current;
    if (!viewport || !element) return;
    const fit = () => {
      const keyboardOpen = viewport.height < window.innerHeight * KEYBOARD_RATIO;
      element.style.maxHeight = keyboardOpen ? `${viewport.height - CHROME_PX}px` : "";
      if (keyboardOpen) element.scrollIntoView({ block: "end" });
    };
    viewport.addEventListener("resize", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      element.style.maxHeight = "";
    };
  }, [ref]);
}
