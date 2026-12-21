import type { ReactNode } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

/** Asks before an action. Cancel has the focus, so Enter alone never confirms. */
export function ConfirmDialog({ title, message, confirmLabel, cancelLabel = 'Cancel', danger = false, busy = false, onConfirm, onCancel }: {
  title: ReactNode;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal title={title} description={message} size="sm" role="alertdialog" onClose={() => { if (!busy) onCancel(); }}
      footer={<>
        <Button data-autofocus disabled={busy} onClick={onCancel}>{cancelLabel}</Button>
        <Button variant={danger ? 'danger' : 'primary'} disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>
      </>} />
  );
}
