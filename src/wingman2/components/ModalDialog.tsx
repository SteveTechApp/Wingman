import { Dialog } from "@base-ui/react/dialog";
import type { ReactNode } from "react";

export function ModalDialog({
  backdropClassName,
  className,
  onClose,
  children,
}: {
  backdropClassName: string;
  className: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className={backdropClassName} />
        <Dialog.Popup className={`wm-modal-dialog ${className}`}>{children}</Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
