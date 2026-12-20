import React, { useState } from 'react';
import { X, MapPinPlus } from 'lucide-react';

export default function AddGroundModal({ open, onClose, onAdd, isLiveAws }) {
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [lat, setLat] = useState('28.5920');
  const [lng, setLng] = useState('77.2290');
  const [surface, setSurface] = useState('Natural Turf');
  const [floodlights, setFloodlights] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!name.trim()) {
      setError('Please enter a ground name.');
      return;
    }
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      setError('Latitude and longitude must be valid numbers.');
      return;
    }
    setSaving(true);
    try {
      await onAdd({
        name: name.trim(),
        area: area.trim() || 'Campus Grounds',
        lat: parsedLat,
        lng: parsedLng,
        surface,
        floodlights,
      });
      setName('');
      setArea('');
      onClose();
    } catch (err) {
      setError(err.message || 'Could not add ground.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-[#dfe5df] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pitch-100 text-pitch-900">
              <MapPinPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-ink">Add Cricket Ground</h2>
              <p className="text-xs text-slate-500">
                {isLiveAws
                  ? 'Saved straight to DynamoDB and polled by EventBridge.'
                  : 'Added to your local session with a sparse outer sensor profile.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-700">Ground Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., JNU East Pavilion"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-pitch-700"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Campus / Locality</label>
            <input
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g., Munirka, South Delhi"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-pitch-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">Latitude</label>
              <input
                type="text"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm outline-none focus:border-pitch-700"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Longitude</label>
              <input
                type="text"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm outline-none focus:border-pitch-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">Surface</label>
              <select
                value={surface}
                onChange={(e) => setSurface(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-pitch-700"
              >
                <option>Natural Turf</option>
                <option>Astro Turf</option>
                <option>Matting + Turf</option>
              </select>
            </div>
            <label className="mt-5 flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={floodlights}
                onChange={(e) => setFloodlights(e.target.checked)}
                className="h-4 w-4 rounded accent-pitch-800"
              />
              Floodlights
            </label>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-pitch-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-pitch-800 disabled:opacity-60"
            >
              {saving ? 'Adding...' : 'Add Ground'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
