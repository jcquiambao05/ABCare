import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { Button, Modal } from './ui';

/** The link a patient opens to confirm an appointment */
export default function ConfirmLink({ link, onClose }: { link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      // Only secure addresses (https or localhost) have the clipboard
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { toast.warn('Copying is blocked here. Select the link and copy it.'); }
  };

  return (
    <Modal size="sm" title="Patient confirmation link" onClose={onClose}
      description="Send this link to the patient. They open it to confirm the appointment. It works for 48 hours."
      footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div className="flex items-start gap-3 rounded-panel border border-border bg-bg p-3">
        <p className="min-w-0 flex-1 select-all break-all font-mono text-12 text-text-2">{link}</p>
        <Button size="sm" onClick={copy}>{copied ? <><Check /> Copied</> : <><Copy /> Copy</>}</Button>
      </div>
    </Modal>
  );
}
