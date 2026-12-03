"use client";

import { useState, useCallback, useEffect, createContext, useContext, type ReactNode } from "react";
import { m, AnimatePresence } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { duration, ease } from "@/lib/motion/tokens";

const STORAGE_KEY = "settings:v2:lastOpen";

interface AccordionContextType {
  openSections: Set<string>;
  toggle: (id: string) => void;
}

const AccordionContext = createContext<AccordionContextType>({
  openSections: new Set(),
  toggle: () => {},
});

interface SettingsAccordionProps {
  children: ReactNode;
}

function getInitialOpen(): Set<string> {
  if (typeof window === "undefined") return new Set();

  // 1. Deep-link via hash: /settings#security
  const hash = window.location.hash.replace("#", "");
  if (hash) return new Set([hash]);

  // 2. Deep-link via query param: /settings?open=security
  const params = new URLSearchParams(window.location.search);
  const openParam = params.get("open");
  if (openParam) return new Set([openParam]);

  // 3. Default: all collapsed
  return new Set();
}

export function SettingsAccordion({ children }: SettingsAccordionProps) {
  const [openSections, setOpenSections] = useState<Set<string>>(getInitialOpen);

  // Clean up any stale localStorage from previous versions
  useEffect(() => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }, []);

  // Scroll deep-linked section into view
  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (hash) {
      requestAnimationFrame(() => {
        document.getElementById(`section-${hash}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, []);

  const toggle = useCallback((id: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Listen for external requests to open a section (e.g. from footer "Log out of all devices")
  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id) {
        setOpenSections((prev) => {
          if (prev.has(id)) return prev;
          const next = new Set(prev);
          next.add(id);
          return next;
        });
      }
    };
    window.addEventListener("settings:open-section", handler);
    return () => window.removeEventListener("settings:open-section", handler);
  }, []);

  return (
    <AccordionContext.Provider value={{ openSections, toggle }}>
      <div className="space-y-6">{children}</div>
    </AccordionContext.Provider>
  );
}

interface AccordionSectionProps {
  id: string;
  icon: ReactNode;
  title: string;
  description?: string;
  badge?: string | number;
  badgeColor?: string;
  children: ReactNode;
  /** Render as always-open (no collapse) */
  alwaysOpen?: boolean;
  /** Right-side header content (e.g. toggle switch) */
  headerRight?: ReactNode;
  className?: string;
  /** Tailwind classes for icon background/text color */
  iconColor?: string;
}

export function AccordionSection({
  id,
  icon,
  title,
  description,
  badge,
  badgeColor,
  children,
  alwaysOpen,
  headerRight,
  className,
  iconColor,
}: AccordionSectionProps) {
  const { openSections, toggle } = useContext(AccordionContext);
  const isOpen = alwaysOpen || openSections.has(id);

  return (
    // A row in its zone's grouped list (.list-group) — never a card of its own.
    <section className={cn("overflow-hidden", className)}>
      <div
        role="button"
        tabIndex={0}
        id={`header-${id}`}
        onClick={() => !alwaysOpen && toggle(id)}
        onKeyDown={(e) => { if (!alwaysOpen && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(id); } }}
        className={cn(
          "flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition-colors",
          !alwaysOpen && "hover:bg-[var(--surface-quiet)]",
          !alwaysOpen && "cursor-pointer",
          alwaysOpen && "cursor-default"
        )}
        aria-expanded={isOpen}
        aria-controls={`section-${id}`}
      >
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-ui-md transition-colors", iconColor)} style={!iconColor ? { background: 'var(--surface-secondary)', color: 'var(--text-secondary)' } : undefined}>
          {icon}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[0.9375rem] font-medium" style={{ color: 'var(--text-primary)' }}>
              {title}
            </h2>
            {badge !== undefined && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-medium leading-none font-numeric",
                  badgeColor || "bg-[var(--surface-secondary)] text-[var(--text-secondary)]"
                )}
              >
                {badge}
              </span>
            )}
          </div>
          {description && (
            <p className="mt-0.5 truncate text-[0.8125rem]" style={{ color: 'var(--text-muted)' }}>
              {description}
            </p>
          )}
        </div>
        {headerRight && (
          <div onClick={(e) => e.stopPropagation()}>{headerRight}</div>
        )}
        {!alwaysOpen && (
          <ChevronDown
            size={18}
            aria-hidden="true"
            className={cn(
              "shrink-0 transition-transform duration-200",
              isOpen && "rotate-180"
            )}
            style={{ color: 'var(--text-tertiary)' }}
          />
        )}
      </div>
      <AnimatePresence initial={false}>
      {isOpen && (
      <m.div
        id={`section-${id}`}
        role="region"
        aria-labelledby={`header-${id}`}
        initial={{ height: 0, opacity: 0 }}
        animate={{ height: "auto", opacity: 1 }}
        exit={{ height: 0, opacity: 0 }}
        transition={{ duration: duration.normal, ease: ease.inOut }}
        style={{ overflow: "hidden" }}
      >
          <div className="border-t px-4 pb-5 pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
            {children}
          </div>
      </m.div>
      )}
      </AnimatePresence>
    </section>
  );
}
