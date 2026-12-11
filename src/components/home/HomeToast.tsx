"use client";

interface HomeToastProps {
  text: string;
  color: string;
  onUndo?: () => void;
}

/**
 * Confirmation, with a way back.
 *
 * Every log, edit and delete says what happened and — where it can be
 * reversed — offers Undo, so nothing on this screen needs a confirm dialog
 * before it happens.
 */
export function HomeToast({ text, color, onUndo }: HomeToastProps) {
  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: "50%",
        transform: "translateX(-50%)",
        width: "min(100% - 48px, 382px)",
        bottom: `calc(106px + env(safe-area-inset-bottom, 0px))`,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "12px 8px 12px 16px",
        borderRadius: 16,
        background: "var(--dock)",
        color: "var(--on-dock)",
        zIndex: 40,
        animation: "es-toast-in .45s cubic-bezier(.3,1.4,.45,1)",
      }}
    >
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: color, flex: "none" }} />
      <span style={{ flex: 1, fontSize: 14 }}>{text}</span>
      {onUndo && (
        <button
          type="button"
          className="es-btn"
          data-es-undo=""
          onClick={onUndo}
          style={{ color: "var(--undo)", fontSize: 14, fontWeight: 650, padding: "8px 10px" }}
        >
          Undo
        </button>
      )}
    </div>
  );
}
