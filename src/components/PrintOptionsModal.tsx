import { useState } from 'react';
import { Printer } from 'lucide-react';
import type { PrintOptions } from '../lib/printRecord';
import { Button, Checkbox, Input, Label, Modal, Tabs } from './ui';

export default function PrintOptionsModal({ patientName, onPrint, onClose }: { patientName: string; onPrint: (options: PrintOptions) => void; onClose: () => void }) {
  const [options, setOptions] = useState<PrintOptions>({
    sections: { general: true, history: true, consultations: true, procedures: true, prescriptions: false },
    dateFrom: '', dateTo: '', consultationStatus: 'all',
  });
  const set = (patch: Partial<PrintOptions>) => setOptions(o => ({ ...o, ...patch }));
  const { sections, dateFrom, dateTo, consultationStatus } = options;

  return (
    <Modal size="sm" title="Print record" description={patientName} onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!Object.values(sections).some(Boolean)} onClick={() => onPrint(options)}><Printer /> Print</Button>
      </>}>
      <fieldset>
        <legend className="mb-1 text-13 font-medium">Sections</legend>
        {([['general', 'General data'], ['history', 'Medical history'], ['consultations', 'Consultations'], ['procedures', 'Procedures'], ['prescriptions', 'Prescriptions']] as const)
          .map(([key, label]) => (
            <Checkbox key={key} checked={sections[key]} onChange={on => set({ sections: { ...sections, [key]: on } })}>{label}</Checkbox>
          ))}
      </fieldset>
      {sections.consultations && (
        <div className="mt-4 flex flex-col gap-4 border-t border-border pt-4">
          <div className="grid grid-cols-2 gap-3">
            <Input type="date" label="Consultations from" value={dateFrom} max={dateTo || undefined} onChange={e => set({ dateFrom: e.target.value })} />
            <Input type="date" label="To" value={dateTo} min={dateFrom || undefined} onChange={e => set({ dateTo: e.target.value })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Status</Label>
            <Tabs label="Consultation status" value={consultationStatus} onChange={id => set({ consultationStatus: id })}
              items={[{ id: 'all', label: 'All' }, { id: 'reviewed', label: 'Reviewed' }, { id: 'pending', label: 'Pending' }]} />
          </div>
        </div>
      )}
    </Modal>
  );
}
