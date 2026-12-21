import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import { cabinetOf, calcAge, compareNames, formatPhone } from '../lib/format';
import type { Patient } from '../types/index';
import { Avatar, Modal } from './ui';

const MAX_RESULTS = 20;

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Finds a patient by name in any word order, or by phone number */
function searchPatients(patients: Patient[], query: string): Patient[] {
  const words = plain(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return [];
  const digits = /^[\d\s()+-]+$/.test(query) ? query.replace(/\D/g, '') : '';
  return patients
    .filter(p => {
      const name = plain(p.full_name);
      return words.every(w => name.includes(w))
        || (digits.length >= 3 && (p.contact_number ?? '').replace(/\D/g, '').includes(digits));
    })
    .sort((a, b) => compareNames(a.full_name, b.full_name));
}

export default function PatientSearch({ patients, onSelect, onClose }: {
  patients: Patient[];
  onSelect: (patient: Patient) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const matches = useMemo(() => searchPatients(patients, query), [patients, query]);
  const results = matches.slice(0, MAX_RESULTS);
  const activeId = results[active] ? `patient-result-${results[active].id}` : undefined;

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && results[active]) { e.preventDefault(); onSelect(results[active]); return; }
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !results.length) return;
    e.preventDefault();
    setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
  };

  return (
    <Modal title="Search patients" onClose={onClose} closeOnBackdrop>
      <div className="relative">
        <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
        <input data-autofocus value={query} placeholder="Name or phone number"
          onChange={e => { setQuery(e.target.value); setActive(0); }} onKeyDown={handleKeyDown}
          role="combobox" aria-label="Name or phone number" aria-expanded={results.length > 0}
          aria-controls="patient-results" aria-activedescendant={activeId} autoComplete="off"
          className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-14 text-text placeholder:text-text-muted
            focus:outline-2 focus:outline-offset-1 focus:outline-accent" />
      </div>
      {/* Fixed height, so the dialog does not jump while typing */}
      <div className="mt-3 h-80 overflow-y-auto">
        <ul ref={listRef} id="patient-results" role="listbox" aria-label="Patients">
          {results.map((p, i) => {
            const age = calcAge(p.date_of_birth) ?? p.age;
            return (
              <li key={p.id} id={`patient-result-${p.id}`} role="option" aria-selected={i === active}
                onMouseMove={() => { if (i !== active) setActive(i); }} onClick={() => onSelect(p)}
                className={`flex items-center gap-3 rounded-control px-2.5 py-2 cursor-pointer ${i === active ? 'bg-accent-soft' : ''}`}>
                <Avatar name={p.full_name} src={p.profile_photo_path ? `/${p.profile_photo_path}` : null} selected={i === active} />
                <span className="min-w-0">
                  <span className="block truncate text-14 font-medium text-text">{p.full_name}</span>
                  <span className="block truncate text-12 text-text-muted">
                    {[age !== null && `${age} yrs`, p.gender, formatPhone(p.contact_number), `Cabinet ${cabinetOf(p.full_name)}`].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
        <p role="status" className="px-2.5 py-2 text-13 text-text-muted">
          {!query.trim() ? 'Type a name or phone number.'
            : !matches.length ? 'No patients found.'
            : matches.length > MAX_RESULTS ? `Showing ${MAX_RESULTS} of ${matches.length}. Type more to narrow the list.`
            : ''}
        </p>
      </div>
    </Modal>
  );
}
