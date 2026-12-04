import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';

function ReplyPanel({
  id,
  children,
  instant = false,
}: {
  id: string;
  children: ReactNode;
  instant?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const present = useIsPresent();
  function revealIfNeeded() {
    const element = panel.current;
    if (!present || !element?.contains(document.activeElement)) return;
    // Only bring the nearby editor into view; never scroll back to the main form.
    if (element.getBoundingClientRect().bottom > window.innerHeight - 80)
      element.scrollIntoView({ block: 'nearest', behavior: instant ? 'auto' : 'smooth' });
  }
  useEffect(() => {
    if (present) panel.current?.querySelector('textarea')?.focus({ preventScroll: true });
    if (instant) revealIfNeeded();
  }, [present, instant]);
  return (
    <motion.div
      ref={panel}
      id={id}
      className="inline-reply-reveal"
      inert={!present || undefined}
      aria-hidden={!present || undefined}
      initial={instant ? false : { height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: instant ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      onAnimationComplete={revealIfNeeded}
    >
      {children}
    </motion.div>
  );
}

export function ReplyReveal({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  if (reducedMotion)
    return open ? (
      <ReplyPanel id={id} instant>
        {children}
      </ReplyPanel>
    ) : null;
  return (
    <AnimatePresence initial={false}>
      {open && (
        <ReplyPanel key={id} id={id}>
          {children}
        </ReplyPanel>
      )}
    </AnimatePresence>
  );
}
