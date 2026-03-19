// client/src/components/ContextSelector.tsx
// Context bar shown below the header — office + service selectors.

import { useFeedContext } from '../context/FeedContext';

export function ContextSelector() {
  const {
    offices,
    services,
    selectedOffice,
    selectedService,
    setSelectedOffice,
    setSelectedService,
    loadingOffices,
    loadingServices,
  } = useFeedContext();

  const handleOfficeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = Number(e.target.value);
    if (!id) {
      setSelectedOffice(null);
    } else {
      const found = offices.find(o => o.id === id) ?? null;
      setSelectedOffice(found);
    }
  };

  const handleServiceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = Number(e.target.value);
    if (!id) {
      setSelectedService(null);
    } else {
      const found = services.find(s => s.id === id) ?? null;
      setSelectedService(found);
    }
  };

  const hasBoth = selectedOffice !== null && selectedService !== null;

  return (
    <div className="bg-green-800 border-b border-green-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4 py-2 flex-wrap">
          {/* Office selector */}
          <div className="flex items-center gap-2">
            <label htmlFor="ctx-office" className="text-xs font-medium text-green-200 whitespace-nowrap">
              Office
            </label>
            <select
              id="ctx-office"
              value={selectedOffice?.id ?? ''}
              onChange={handleOfficeChange}
              disabled={loadingOffices}
              className="text-xs px-2 py-1 rounded border border-green-600 bg-green-700 text-white focus:outline-none focus:ring-2 focus:ring-green-400 disabled:opacity-50 min-w-[140px]"
            >
              <option value="">All Offices</option>
              {offices.map(o => (
                <option key={o.id} value={o.id}>
                  {o.name} ({o.state})
                </option>
              ))}
            </select>
          </div>

          {/* Service selector */}
          <div className="flex items-center gap-2">
            <label htmlFor="ctx-service" className="text-xs font-medium text-green-200 whitespace-nowrap">
              Service
            </label>
            <select
              id="ctx-service"
              value={selectedService?.id ?? ''}
              onChange={handleServiceChange}
              disabled={loadingServices}
              className="text-xs px-2 py-1 rounded border border-green-600 bg-green-700 text-white focus:outline-none focus:ring-2 focus:ring-green-400 disabled:opacity-50 min-w-[160px]"
            >
              <option value="">All Services</option>
              {services.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Breadcrumb */}
          {hasBoth && (
            <div className="flex items-center gap-1.5 text-xs text-green-100 bg-green-700 px-3 py-1 rounded-full border border-green-600">
              <span className="font-medium">{selectedOffice!.city}, {selectedOffice!.state}</span>
              <svg className="w-3 h-3 text-green-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
              <span className="font-medium">{selectedService!.name}</span>
            </div>
          )}

          {/* Clear button */}
          {(selectedOffice !== null || selectedService !== null) && (
            <button
              onClick={() => { setSelectedOffice(null); setSelectedService(null); }}
              className="text-xs text-green-300 hover:text-white transition-colors underline ml-auto"
            >
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
