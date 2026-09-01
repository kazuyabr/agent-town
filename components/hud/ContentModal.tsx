import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import "./content-modal.css";

interface ContentModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

export function ContentModal({ open, onClose, title, children }: ContentModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="content-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="content-modal pixel-panel">
        <div className="content-modal__header">
          <span className="content-modal__title">{title}</span>
          <button type="button" className="content-modal__close" onClick={onClose} title="Close">
            <X size={14} />
          </button>
        </div>
        <div className="content-modal__body">{children}</div>
      </div>
    </div>
  );
}
