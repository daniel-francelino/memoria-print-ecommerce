import { useEffect, useRef, useState } from "react";
import { ChevronDown, Globe } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES, type Language } from "@/lib/shared/language";

/** Custom language select (not the browser's native <select>). */
export function LanguageSwitcher({
  language,
  onChange,
  languages = SUPPORTED_LANGUAGES,
}: {
  language: Language;
  onChange: (language: Language) => void;
  /** The languages offered; all of them by default. */
  languages?: readonly Language[];
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <motion.button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        whileTap={{ scale: 0.96 }}
        className="flex items-center gap-1.5 rounded-full border border-borda px-3 py-1.5 text-sm font-medium text-tinta-suave transition-colors hover:border-terracota hover:text-terracota"
      >
        <Globe className="h-4 w-4" aria-hidden="true" />
        {language.toUpperCase()}
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            style={{ transformOrigin: "top right" }}
            className="paper-grain absolute right-0 z-10 mt-2 w-40 overflow-hidden rounded-2xl border border-borda bg-areia-clara py-1 shadow-[4px_6px_0_0] shadow-argila/25"
          >
            {languages.map((code) => (
              <li key={code}>
                <button
                  type="button"
                  role="option"
                  aria-selected={code === language}
                  onClick={() => {
                    onChange(code);
                    setOpen(false);
                  }}
                  className={`block w-full px-4 py-2 text-left text-sm transition-colors hover:bg-areia-escura ${
                    code === language ? "font-semibold text-terracota" : "text-tinta-suave"
                  }`}
                >
                  {LANGUAGE_LABELS[code]}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
