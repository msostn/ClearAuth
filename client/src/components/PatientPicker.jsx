import { useEffect, useState } from 'react';
import * as api from '../api';

/** Search-as-you-type patient picker. `value` is { _id, name, memberId } or null. */
export default function PatientPicker({ value, onChange, error }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    if (value) return undefined;
    let cancelled = false;
    // Wait for typing to pause before searching.
    const timer = setTimeout(() => {
      api
        .searchPatients(query)
        .then(({ patients }) => {
          if (cancelled) return;
          setResults(patients);
          setSearchError('');
        })
        .catch((err) => {
          if (!cancelled) setSearchError(err.message);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, value]);

  if (value) {
    return (
      <div className="text-sm">
        <span className="font-medium text-slate-700">Patient</span>
        <div className="mt-1 flex items-center justify-between rounded-md border border-slate-300 bg-slate-50 px-3 py-2">
          <span>
            {value.name} <span className="text-slate-500">· {value.memberId}</span>
          </span>
          <button type="button" onClick={() => onChange(null)} className="text-teal-700 hover:underline">
            Change
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="text-sm">
      <label htmlFor="patient-search" className="font-medium text-slate-700">
        Patient
      </label>
      <input
        id="patient-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search by name or member ID"
        className={`mt-1 w-full rounded-md border px-3 py-2 focus:outline-none ${error ? 'border-red-500' : 'border-slate-300 focus:border-teal-600'}`}
        aria-invalid={Boolean(error)}
      />
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
      {searchError && <span className="mt-1 block text-xs text-red-600">{searchError}</span>}
      <ul className="mt-1 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200" aria-label="Matching patients">
        {results.map((p) => (
          <li key={p._id}>
            <button type="button" onClick={() => onChange(p)} className="w-full px-3 py-2 text-left hover:bg-teal-50">
              {p.name} <span className="text-slate-500">· {p.memberId}</span>
            </button>
          </li>
        ))}
        {results.length === 0 && !searchError && <li className="px-3 py-2 text-slate-500">No matching patients</li>}
      </ul>
    </div>
  );
}
