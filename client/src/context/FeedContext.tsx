// client/src/context/FeedContext.tsx
// Global context for selected office and service — persisted in localStorage.

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Office, Service } from '../types';
import { officesApi, servicesApi } from '../api';

const LS_OFFICE_KEY = 'rss_selected_office_id';
const LS_SERVICE_KEY = 'rss_selected_service_id';

interface FeedContextValue {
  offices: Office[];
  services: Service[];
  selectedOffice: Office | null;
  selectedService: Service | null;
  setSelectedOffice: (office: Office | null) => void;
  setSelectedService: (service: Service | null) => void;
  loadingOffices: boolean;
  loadingServices: boolean;
  refreshOffices: () => Promise<void>;
}

const FeedContext = createContext<FeedContextValue | null>(null);

export function useFeedContext(): FeedContextValue {
  const ctx = useContext(FeedContext);
  if (!ctx) {
    throw new Error('useFeedContext must be used inside FeedProvider');
  }
  return ctx;
}

export function FeedProvider({ children }: { children: React.ReactNode }) {
  const [offices, setOffices] = useState<Office[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [selectedOffice, setSelectedOfficeState] = useState<Office | null>(null);
  const [selectedService, setSelectedServiceState] = useState<Service | null>(null);
  const [loadingOffices, setLoadingOffices] = useState(true);
  const [loadingServices, setLoadingServices] = useState(true);

  const loadOffices = useCallback(async () => {
    setLoadingOffices(true);
    try {
      const data = await officesApi.getAll();
      setOffices(data);

      // Restore persisted selection
      const savedOfficeId = localStorage.getItem(LS_OFFICE_KEY);
      if (savedOfficeId) {
        const found = data.find(o => o.id === Number(savedOfficeId));
        if (found) setSelectedOfficeState(found);
      }
    } catch (err) {
      console.error('Failed to load offices', err);
    } finally {
      setLoadingOffices(false);
    }
  }, []);

  const loadServices = useCallback(async () => {
    setLoadingServices(true);
    try {
      const data = await servicesApi.getAll();
      setServices(data);

      // Restore persisted selection
      const savedServiceId = localStorage.getItem(LS_SERVICE_KEY);
      if (savedServiceId) {
        const found = data.find(s => s.id === Number(savedServiceId));
        if (found) setSelectedServiceState(found);
      }
    } catch (err) {
      console.error('Failed to load services', err);
    } finally {
      setLoadingServices(false);
    }
  }, []);

  useEffect(() => {
    void loadOffices();
    void loadServices();
  }, [loadOffices, loadServices]);

  const setSelectedOffice = useCallback((office: Office | null) => {
    setSelectedOfficeState(office);
    if (office) {
      localStorage.setItem(LS_OFFICE_KEY, String(office.id));
    } else {
      localStorage.removeItem(LS_OFFICE_KEY);
    }
  }, []);

  const setSelectedService = useCallback((service: Service | null) => {
    setSelectedServiceState(service);
    if (service) {
      localStorage.setItem(LS_SERVICE_KEY, String(service.id));
    } else {
      localStorage.removeItem(LS_SERVICE_KEY);
    }
  }, []);

  return (
    <FeedContext.Provider
      value={{
        offices,
        services,
        selectedOffice,
        selectedService,
        setSelectedOffice,
        setSelectedService,
        loadingOffices,
        loadingServices,
        refreshOffices: loadOffices,
      }}
    >
      {children}
    </FeedContext.Provider>
  );
}
