// src/services/tripService.js

import api from './api';
import dayjs from 'dayjs';
import { fuelService } from './fuelService';

/* ============================================================
   UTILITY FUNCTIONS
   ============================================================ */

/**
 * Format date for backend API
 */
const formatDateForBackend = (date) => {
  if (!date) return null;
  return dayjs(date).format('YYYY-MM-DDTHH:mm:ss');
};

/**
 * Sanitize field values
 */
const sanitizeField = (value) => {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
};

/**
 * Unwrap response data
 */
const unwrap = (response) => {
  if (!response) return null;
  return response?.data !== undefined ? response.data : response;
};

/**
 * Normalize paginated responses
 */
const normalizePage = (data, fallbackPage = 0, fallbackSize = 10) => ({
  content: data?.content || [],
  totalElements: data?.totalElements || 0,
  totalPages: data?.totalPages || 1,
  number: data?.number ?? fallbackPage,
  size: data?.size ?? fallbackSize,
});

/**
 * The api.js interceptor rejects with { status, message, data, originalError }
 * instead of the raw AxiosError, so `error.response` is usually undefined here.
 * Read the HTTP response from whichever shape we received.
 */
const getErrorResponse = (error) =>
  error?.response ||
  error?.originalError?.response ||
  (error?.status !== undefined ? { status: error.status, data: error.data } : undefined);

/**
 * Handle API errors consistently
 */
const handleApiError = (error, context = '') => {
  console.error(`❌ ${context}:`, error);
  
  const res = getErrorResponse(error);
  let message = error.message || 'An unexpected error occurred';
  
  if (res?.data?.errors) {
    const errorMessages = Object.entries(res.data.errors)
      .map(([field, msg]) => `${field}: ${msg}`)
      .join(', ');
    message = `Validation errors: ${errorMessages}`;
  } else if (res?.data?.detail) {
    message = res.data.detail;
  } else if (res?.data?.message) {
    message = res.data.message;
  } else if (res?.status === 404) {
    message = 'Resource not found';
  } else if (res?.status === 401) {
    message = 'Unauthorized - Please log in again';
  } else if (res?.status === 403) {
    message = 'Forbidden - You do not have permission';
  } else if (res?.status === 500) {
    message = 'Server error - Please try again later';
  }
  
  error.userMessage = message;
  return error;
};

/**
 * Build trip payload with common fields
 */
const buildTripPayload = (tripData) => ({
  ...tripData,
  startDate: formatDateForBackend(tripData.startDate),
  endDate: formatDateForBackend(tripData.endDate),
  plannedStartDate: formatDateForBackend(tripData.plannedStartDate),
  plannedEndDate: formatDateForBackend(tripData.plannedEndDate),
  cargoDescription: sanitizeField(tripData.cargoDescription),
  fromDepotKm: sanitizeField(tripData.fromDepotKm),
  toDepotKm: sanitizeField(tripData.toDepotKm),
  departedFrom: sanitizeField(tripData.departedFrom),
  departureLocation: sanitizeField(tripData.departureLocation),
  isFromDepot: tripData.isFromDepot ?? false,
});

/**
 * Handle paginated response
 */
const handlePaginatedResponse = (data) => {
  if (data?.content !== undefined) {
    return normalizePage(data);
  }
  
  const dataArray = Array.isArray(data) ? data : (data?.data ?? []);
  return normalizePage({
    content: dataArray,
    totalElements: dataArray.length,
    totalPages: 1,
    number: 0,
    size: dataArray.length,
  });
};

/**
 * Sleep helper for retry logic
 */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/* ============================================================
   TRIP SERVICE - MAIN EXPORT
   ============================================================ */

export const tripService = {

  // ============================================================
  // CRUD OPERATIONS
  // ============================================================

  /**
   * Get all trips with pagination and filters
   */
  getAllTrips: async (params = {}) => {
    try {
      if (params.page !== undefined) {
        params.page = Number(params.page);
      }
      if (params.size !== undefined) {
        params.size = Number(params.size);
      }
      
      if (params.sortBy) {
        const sortOrder = params.sortOrder || 'DESC';
        params.sort = `${params.sortBy},${sortOrder.toLowerCase()}`;
        delete params.sortBy;
        delete params.sortOrder;
      }
      
      if (!params.sort) {
        params.sort = 'id,desc';
      }
      
      console.log('📤 getAllTrips params:', params);
      
      const response = await api.get('/trips', { params });
      const rawData = unwrap(response);
      
      console.log('📥 getAllTrips response:', {
        page: rawData?.number,
        totalElements: rawData?.totalElements,
        totalPages: rawData?.totalPages,
        contentLength: rawData?.content?.length
      });
      
      return handlePaginatedResponse(rawData);
    } catch (error) {
      throw handleApiError(error, 'Fetching trips');
    }
  },

       /**
       * Get trip by trip number with fallback to search
       * ✅ Handles 500 errors gracefully
       */
      getTripByTripNumber: async (tripNumber) => {
        try {
          const cleanedNumber = tripNumber.toUpperCase().trim();
          
          if (!cleanedNumber) {
            throw new Error('Please enter a trip number');
          }
          
          console.log(`🔍 Fetching trip by number: ${cleanedNumber}`);
          
          // First try the direct endpoint
          try {
            const response = await api.get(`/trips/number/${encodeURIComponent(cleanedNumber)}`);
            const data = unwrap(response);
            if (data) {
              console.log(`✅ Found trip by number: ${cleanedNumber}`);
              return data;
            }
          } catch (directError) {
            console.warn(`Direct endpoint failed for ${cleanedNumber}:`, directError.response?.status);
            // If it's a 500 error or any error, fallback to search
          }
          
          // Fallback: Try to get trips with a search filter first
          try {
            // Try searching with the trip number
            const searchResponse = await api.get('/trips', {
              params: { 
                search: cleanedNumber,
                size: 100,
                sort: 'id,desc'
              }
            });
            
            // api.js already returns the response body, so read .content directly
            const trips = unwrap(searchResponse)?.content || [];
            console.log(`🔍 Search returned ${trips.length} trips matching "${cleanedNumber}"`);
            
            if (trips.length > 0) {
              // Try exact match first
              let foundTrip = trips.find(t => 
                t.tripNumber?.toUpperCase() === cleanedNumber
              );
              
              // If no exact match, try contains
              if (!foundTrip) {
                foundTrip = trips.find(t => 
                  t.tripNumber?.toUpperCase().includes(cleanedNumber)
                );
              }
              
              if (foundTrip) {
                console.log(`✅ Found trip via search: ${foundTrip.tripNumber}`);
                return foundTrip;
              }
              
              // If we found trips but no exact match, show suggestions
              const suggestions = trips.slice(0, 5).map(t => t.tripNumber).join(', ');
              throw new Error(`Trip "${tripNumber}" not found. Did you mean: ${suggestions}?`);
            }
            
            // If search returned 0, try getting all trips to show suggestions
            console.log(`No trips found for "${cleanedNumber}", fetching all trips for suggestions...`);
            
            const allTripsResponse = await api.get('/trips', {
              params: { 
                size: 100,
                sort: 'id,desc'
              }
            });
            
            const allTrips = unwrap(allTripsResponse)?.content || [];
            console.log(`Found ${allTrips.length} total trips`);
            
            if (allTrips.length === 0) {
              throw new Error(`No trips found in the system. Please check your connection or try again later.`);
            }
            
            // Show available trip numbers
            const examples = allTrips.slice(0, 5).map(t => t.tripNumber).join(', ');
            throw new Error(`Trip "${tripNumber}" not found. Available trip numbers include: ${examples}`);
            
          } catch (searchError) {
            console.error(`Search fallback failed:`, searchError);
            if (searchError.message) {
              throw searchError;
            }
            throw new Error(`Trip "${tripNumber}" not found. Please check the trip number and try again.`);
          }
          
        } catch (error) {
          console.error(`Error fetching trip by number ${tripNumber}:`, error);
          if (error.message) {
            throw error;
          }
          throw new Error(`Trip "${tripNumber}" not found`);
        }
      },

  /**
   * Get trip by ID with retry logic for race conditions
   */
  getTripById: async (id, retries = 3, delay = 500) => {
    let lastError;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        console.log(`📤 Fetching trip ${id} (attempt ${attempt}/${retries})`);
        const response = await api.get(`/trips/${id}`);
        const data = unwrap(response);
        if (data) {
          console.log(`✅ Trip ${id} fetched successfully`);
          return data;
        }
      } catch (error) {
        lastError = error;
        if (getErrorResponse(error)?.status !== 404 || attempt === retries) {
          throw handleApiError(error, `Fetching trip ${id}`);
        }
        console.warn(`⚠️ Trip ${id} not found (attempt ${attempt}), retrying in ${delay}ms...`);
        await sleep(delay);
      }
    }
    throw lastError;
  },

  /**
   * Create a new trip
   */
  createTrip: async (tripData) => {
    try {
      const payload = buildTripPayload(tripData);
      console.log('📤 Creating trip payload:', payload);
      const response = await api.post('/trips', payload);
      const result = unwrap(response);
      console.log('✅ Trip created successfully:', result);
      return result;
    } catch (error) {
      throw handleApiError(error, 'Creating trip');
    }
  },

  /**
   * Create trip from DTO
   */
  createTripFromDto: async (tripDto) => {
    try {
      const response = await api.post('/trips/dto', tripDto);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, 'Creating trip from DTO');
    }
  },

  /**
   * Update an existing trip
   */
  updateTrip: async (tripId, tripData) => {
    try {
      const payload = buildTripPayload(tripData);
      const response = await api.put(`/trips/${tripId}`, payload);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Updating trip ${tripId}`);
    }
  },

  /**
   * Update trip from DTO
   */
  updateTripFromDto: async (id, tripDto) => {
    try {
      const response = await api.put(`/trips/dto/${id}`, tripDto);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Updating trip ${id} from DTO`);
    }
  },

  /**
   * Delete a trip
   */
  deleteTrip: async (id) => {
    try {
      const response = await api.delete(`/trips/${id}`);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Deleting trip ${id}`);
    }
  },

  /**
   * Finalize a trip
   */
  finalizeTrip: async (id) => {
    try {
      const response = await api.post(`/trips/${id}/finalize`);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Finalizing trip ${id}`);
    }
  },

  /**
   * Batch finalize multiple trips
   */
  batchFinalizeTrips: async (tripIds) => {
    try {
      const response = await api.post('/trips/batch-finalize', tripIds);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, 'Batch finalizing trips');
    }
  },

  // ============================================================
  // TRIP LIFECYCLE
  // ============================================================

  /**
   * Start a trip
   */
  startTrip: async (tripId, startData) => {
    try {
      const payload = {
        actualStartOdometer: startData.startOdometer || startData.actualStartOdometer,
        startTimestamp: new Date().toISOString(),
        ...startData,
      };
      delete payload.startOdometer;

      const response = await api.post(`/trips/${tripId}/start`, payload);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Starting trip ${tripId}`);
    }
  },

  /**
   * End a trip with proper validation
   */
  endTrip: async (tripId, actualEndOdometer) => {
    try {
      if (!tripId || tripId <= 0) {
        throw new Error('Invalid trip ID');
      }
      
      if (actualEndOdometer === undefined || actualEndOdometer === null) {
        throw new Error('Please enter an odometer reading');
      }
      
      const endOdometerNum = parseFloat(actualEndOdometer);
      
      if (isNaN(endOdometerNum) || endOdometerNum <= 0) {
        throw new Error('Please enter a valid odometer reading (positive number)');
      }
      
      // Get trip details to validate against start odometer.
      // Only the fetch is best-effort; a failed validation must still stop the request.
      let startOdometer = null;
      try {
        const tripDetails = await api.get(`/trips/${tripId}`);
        const tripData = unwrap(tripDetails);
        const parsedStart = parseFloat(tripData?.actualStartOdometer);
        startOdometer = Number.isFinite(parsedStart) ? parsedStart : null;
      } catch (fetchError) {
        console.warn(`Could not fetch trip details for validation: ${fetchError.message}`);
      }

      if (startOdometer && endOdometerNum < startOdometer) {
        throw new Error(
          `End odometer (${endOdometerNum.toFixed(2)} km) cannot be less than start odometer (${startOdometer.toFixed(2)} km).`
        );
      }
      
      const response = await api.post(`/trips/${tripId}/end`, {
        actualEndOdometer: endOdometerNum
      });
      
      return unwrap(response);
      
    } catch (error) {
      console.error('❌ Error ending trip:', error);
      
      const detail = getErrorResponse(error)?.data?.detail;
      if (detail) {
        if (detail.includes('cannot be less than start odometer')) {
          throw new Error('End odometer cannot be less than start odometer. Please check the reading.');
        }
        throw new Error(detail);
      }
      
      if (error.message) {
        throw error;
      }
      
      throw new Error('Failed to end trip. Please try again.');
    }
  },

  /**
   * Pause a trip
   */
  pauseTrip: async (tripId, pauseData) => {
    try {
      const payload = {
        ...pauseData,
        pausedAt: new Date().toISOString(),
      };
      const response = await api.post(`/trips/${tripId}/pause`, payload);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Pausing trip ${tripId}`);
    }
  },

  /**
   * Resume a trip
   */
  resumeTrip: async (tripId) => {
    try {
      const response = await api.post(`/trips/${tripId}/resume`);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Resuming trip ${tripId}`);
    }
  },

  // ============================================================
  // INCIDENT MANAGEMENT
  // ============================================================

  /**
   * Get all incidents for a trip - returns empty array on error
   */
  getTripIncidents: async (tripId) => {
    try {
      const response = await api.get(`/trips/${tripId}/incidents`);
      const data = unwrap(response);
      
      if (Array.isArray(data)) return data;
      if (data?.content && Array.isArray(data.content)) return data.content;
      if (data?.data && Array.isArray(data.data)) return data.data;
      
      return [];
    } catch (error) {
      console.warn(`Primary incident endpoint failed for trip ${tripId}:`, error.message);
      
      try {
        const fallbackResponse = await api.get(`/trips/${tripId}/incidents/list`, {
          params: { page: 0, size: 100 }
        });
        const fallbackData = unwrap(fallbackResponse);
        
        if (Array.isArray(fallbackData)) return fallbackData;
        if (fallbackData?.content && Array.isArray(fallbackData.content)) return fallbackData.content;
        if (fallbackData?.data && Array.isArray(fallbackData.data)) return fallbackData.data;
        
        return [];
      } catch (fallbackError) {
        console.warn(`Fallback incident endpoint also failed for trip ${tripId}:`, fallbackError.message);
        return [];
      }
    }
  },

  /**
   * Get active incidents for a trip - returns empty array on error
   */
  getActiveIncidents: async (tripId) => {
    try {
      const response = await api.get(`/trips/${tripId}/incidents/active`);
      const data = unwrap(response);
      return Array.isArray(data) ? data : (data?.data ?? []);
    } catch (error) {
      console.warn(`Error fetching active incidents for trip ${tripId}:`, error.message);
      return [];
    }
  },

  /**
   * Report a new incident
   */
  reportIncident: async (tripId, incidentData) => {
    try {
      const payload = {
        incidentType: incidentData.incidentType,
        severity: incidentData.severity || 'MEDIUM',
        description: incidentData.description,
        location: incidentData.location || null,
        requiresAssistance: incidentData.requiresAssistance || false,
        reportedAt: incidentData.reportedAt || new Date().toISOString(),
        tripId,
        amount: incidentData.amount || null,
        paymentMethod: incidentData.paymentMethod || null,
        referenceNumber: incidentData.referenceNumber || null,
        additionalNotes: incidentData.additionalNotes || null,
        voucherType: incidentData.voucherType || null,
        eventType: incidentData.eventType || null,
        direction: incidentData.direction || null,
      };

      const response = await api.post(`/trips/${tripId}/incidents`, payload);
      return unwrap(response);
    } catch (error) {
      console.error(`Error reporting incident for trip ${tripId}:`, error);
      throw handleApiError(error, `Reporting incident for trip ${tripId}`);
    }
  },

  /**
   * Update an incident
   */
  updateIncident: async (tripId, incidentId, updateData) => {
    try {
      const response = await api.put(
        `/trips/${tripId}/incidents/${incidentId}`,
        updateData
      );
      return unwrap(response);
    } catch (error) {
      console.error(`Error updating incident ${incidentId}:`, error);
      throw handleApiError(error, `Updating incident ${incidentId}`);
    }
  },

  /**
   * Delete an incident
   */
  deleteIncident: async (tripId, incidentId) => {
    try {
      const response = await api.delete(
        `/trips/${tripId}/incidents/${incidentId}`
      );
      return unwrap(response);
    } catch (error) {
      console.error(`Error deleting incident ${incidentId}:`, error);
      throw handleApiError(error, `Deleting incident ${incidentId}`);
    }
  },

  /**
   * Get incident statistics
   */
  getIncidentStats: async (tripId) => {
    try {
      const response = await api.get(`/trips/${tripId}/incidents/stats`);
      return unwrap(response);
    } catch (error) {
      console.warn(`Error fetching incident stats for trip ${tripId}:`, error.message);
      return { totalIncidents: 0, activeIncidents: 0, urgentIncidents: 0 };
    }
  },

  /**
   * Search incidents with filters
   */
  searchIncidents: async (tripId, filters = {}) => {
    try {
      const response = await api.get(
        `/trips/${tripId}/incidents/search`,
        { params: filters }
      );
      const data = unwrap(response);
      return Array.isArray(data) ? data : (data?.data ?? []);
    } catch (error) {
      console.error(`Error searching incidents for trip ${tripId}:`, error);
      throw handleApiError(error, `Searching incidents for trip ${tripId}`);
    }
  },

  /**
   * Get incident by ID
   */
  getIncidentById: async (tripId, incidentId) => {
    try {
      const response = await api.get(`/trips/${tripId}/incidents/${incidentId}`);
      return unwrap(response);
    } catch (error) {
      console.error(`Error fetching incident ${incidentId}:`, error);
      throw handleApiError(error, `Fetching incident ${incidentId}`);
    }
  },

  /**
   * Update incident status
   */
  updateIncidentStatus: async (tripId, incidentId, status, resolutionNotes = '') => {
    try {
      const response = await api.patch(
        `/trips/${tripId}/incidents/${incidentId}/status`,
        { status, resolutionNotes }
      );
      return unwrap(response);
    } catch (error) {
      console.error(`Error updating incident ${incidentId} status:`, error);
      throw handleApiError(error, `Updating incident ${incidentId} status`);
    }
  },

  /**
   * Get paginated incidents
   */
  getTripIncidentsPaginated: async (tripId, page = 0, size = 10, sort = 'reportedAt,desc') => {
    try {
      const response = await api.get(`/trips/${tripId}/incidents`, {
        params: { page, size, sort },
      });
      const data = unwrap(response);
      return normalizePage(data, page, size);
    } catch (error) {
      console.warn(`Error fetching paginated incidents for trip ${tripId}:`, error.message);
      return {
        content: [],
        pageable: { pageNumber: page, pageSize: size },
        totalElements: 0,
        totalPages: 0,
        first: true,
        last: true,
        empty: true
      };
    }
  },

  // ============================================================
  // STATUS MANAGEMENT
  // ============================================================

  /**
   * Get trip status history
   */
  getTripStatusHistory: async (tripId) => {
    try {
      const response = await api.get(`/trips/${tripId}/status-history`);
      const data = unwrap(response);
      return Array.isArray(data) ? data : (data?.data ?? []);
    } catch (error) {
      throw handleApiError(error, `Fetching status history for trip ${tripId}`);
    }
  },

  /**
   * Update trip status
   * Backend: PATCH /api/trips/{id}/status?status=XXX
   * (was POST with a JSON body, which the backend does not accept -> 405).
   * NOTE: the backend has no notes parameter on this endpoint, so `notes` is not sent.
   */
  updateTripStatus: async (tripId, status, notes = '') => {
    try {
      if (notes) {
        console.warn('updateTripStatus: notes are not supported by the backend and were not saved');
      }
      const response = await api.patch(`/trips/${tripId}/status`, null, {
        params: { status: String(status).toUpperCase() },
      });
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Updating status for trip ${tripId}`);
    }
  },

  /**
   * Cancel a trip (keeps the record and its history; use instead of delete
   * once a trip has progressed beyond DRAFT / PLANNED).
   */
  cancelTrip: async (tripId) => {
    return tripService.updateTripStatus(tripId, 'CANCELLED');
  },

  /**
   * ALL trips for one driver or vehicle (reports). The existing getTripsByDriver /
   * getTripsByVehicle only return the first 100 because the backend pages them.
   * /trips/driver/{id} returns a plain list (no totals) - we page until a short page.
   * /trips/vehicle/{id} returns a Page.
   */
  fetchAllTripsFor: async (kind, id, { pageSize = 500, maxRows = 10000 } = {}) => {
    if (!['driver', 'vehicle'].includes(kind)) throw new Error(`Unknown trip owner: ${kind}`);
    if (id === null || id === undefined || id === '') throw new Error(`Please select a ${kind}`);
    try {
      const all = [];
      const seen = new Set();
      const maxPages = Math.ceil(maxRows / pageSize) + 1; // hard stop - never loop forever
      for (let page = 0; page < maxPages; page += 1) {
        const response = await api.get(`/trips/${kind}/${id}`, { params: { page, size: pageSize } });
        const data = unwrap(response);
        const content = Array.isArray(data) ? data : (data?.content || []);
        let added = 0;
        for (const t of content) {
          if (t?.id == null || !seen.has(t.id)) {
            if (t?.id != null) seen.add(t.id);
            all.push(t);
            added += 1;
          }
        }
        // server ignored the page number and returned rows we already have -> stop
        if (content.length > 0 && added === 0) break;
        if (all.length > maxRows) {
          const err = new Error(`More than ${maxRows.toLocaleString()} trips found - please narrow the date range.`);
          err.userMessage = err.message;
          throw err;
        }
        const totalPages = Array.isArray(data) ? null : data?.totalPages;
        if (content.length < pageSize || (totalPages != null && page + 1 >= totalPages)) break;
      }
      return all;
    } catch (error) {
      if (error.userMessage) throw error;
      throw handleApiError(error, `Fetching trips for ${kind} ${id}`);
    }
  },

  /**
   * Fetch ALL trips matching the given list filters (for export), page by page.
   * Rejects if more than `maxRows` match, so a huge export cannot freeze the browser.
   */
  fetchAllTrips: async (filters = {}, { pageSize = 500, maxRows = 10000, onProgress } = {}) => {
    try {
      const all = [];
      const seen = new Set();
      let page = 0;
      let totalPages = 1;
      let totalElements = 0;

      do {
        const response = await api.get('/trips', {
          params: { ...filters, page, size: pageSize, sort: filters.sort || 'id,desc' },
        });
        const data = handlePaginatedResponse(unwrap(response));
        totalPages = data.totalPages || 1;
        totalElements = data.totalElements || data.content.length;

        if (page === 0 && totalElements > maxRows) {
          const err = new Error(
            `${totalElements.toLocaleString()} trips match these filters. ` +
            `Exports are limited to ${maxRows.toLocaleString()} rows - please narrow the filters.`
          );
          err.userMessage = err.message;
          throw err;
        }

        for (const trip of data.content) {
          // de-duplicate in case rows shift between pages while exporting
          if (trip?.id == null || !seen.has(trip.id)) {
            if (trip?.id != null) seen.add(trip.id);
            all.push(trip);
          }
        }
        if (onProgress) onProgress(all.length, totalElements);
        if (data.content.length === 0) break;
        page += 1;
      } while (page < totalPages);

      return all;
    } catch (error) {
      if (error.userMessage) throw error;
      throw handleApiError(error, 'Fetching trips for export');
    }
  },

  // ============================================================
  // METRICS
  // ============================================================

  /**
   * Preview trip metrics
   */
  previewTripMetrics: async (origin, destination, vehicleType = 'TRUCK') => {
    try {
      const response = await api.post('/trip-metrics/preview', {
        originLocation: origin,
        destinationLocation: destination,
        vehicleType,
      });
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, 'Previewing trip metrics');
    }
  },

  /**
   * Calculate and save trip metrics
   */
  calculateTripMetrics: async ({ tripId, origin, destination, vehicleType = 'TRUCK' }) => {
    try {
      const numericTripId = Number(tripId);
      if (!numericTripId || isNaN(numericTripId)) {
        throw new Error(`Invalid tripId: ${tripId}`);
      }
      if (!origin || !destination) {
        throw new Error('Origin and destination are required.');
      }

      const response = await api.post(`/trip-metrics/${numericTripId}/calculate`, {
        originLocation: origin,
        destinationLocation: destination,
        vehicleType,
      });
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Calculating metrics for trip ${tripId}`);
    }
  },

  /**
   * Save trip metrics
   */
  saveTripMetrics: async (tripId, metrics) => {
    try {
      const response = await api.put(`/trip-metrics/${tripId}`, metrics);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Saving metrics for trip ${tripId}`);
    }
  },

  /**
   * Get trip metrics
   */
  getTripMetrics: async (tripId) => {
    try {
      const response = await api.get(`/trip-metrics/${tripId}`);
      return unwrap(response);
    } catch (error) {
      return null;
    }
  },

  // ============================================================
  // FUEL & COSTS
  // ============================================================

  /**
   * Get trip fuel data
   */
  getTripFuelData: async (tripId) => {
    try {
      const fuelSlips = await fuelService.getFuelSlips({ tripId });

      return {
        tripId,
        fuelEntries: fuelSlips.map(slip => ({
          id: slip.id,
          date: slip.transactionDate || slip.date,
          station: slip.stationName,
          stationLocation: slip.location,
          liters: slip.quantity,
          pricePerLiter: slip.unitPrice,
          totalAmount: slip.totalAmount,
          odometer: slip.odometerReading,
          receiptNumber: slip.receiptNumber,
          driverId: slip.driverId,
          driverName: slip.driverName,
          vehicleId: slip.vehicleId,
          vehicleRegNumber: slip.vehicleRegistration,
          finalized: slip.finalized,
        })),
        summary: {
          totalLiters: fuelSlips.reduce((s, f) => s + (parseFloat(f.quantity) || 0), 0),
          totalCost: fuelSlips.reduce((s, f) => s + (parseFloat(f.totalAmount) || 0), 0),
          entriesCount: fuelSlips.length,
        },
      };
    } catch (error) {
      return {
        tripId,
        fuelEntries: [],
        summary: { totalLiters: 0, totalCost: 0, entriesCount: 0 },
      };
    }
  },

  /**
   * Calculate trip cost
   */
  calculateTripCost: async (tripId) => {
    try {
      const response = await api.get(`/trips/${tripId}/cost-analysis`);
      return unwrap(response);
    } catch (error) {
      return { totalCost: 0, costBreakdown: {} };
    }
  },

  // ============================================================
  // LOAD MANAGEMENT
  // ============================================================

  /**
   * Get trips without a load
   */
  getTripsWithoutLoad: async (params = {}) => {
    try {
      const response = await api.get('/trips', { params });
      // api.js already returns the response body (a Page or an array), not the axios response
      const data = unwrap(response);
      const trips = Array.isArray(data) ? data : (data?.content || []);
      const tripsWithoutLoad = trips.filter(trip => !trip.loadId);
      return {
        ...(Array.isArray(data) ? {} : data),
        content: tripsWithoutLoad
      };
    } catch (error) {
      throw handleApiError(error, 'Fetching trips without load');
    }
  },

  // ============================================================
  // FILTERS & QUERIES
  // ============================================================

  /**
   * Filter trips with multiple criteria
   */
  filterTrips: async (filters = {}) => {
    try {
      const response = await api.get('/trips/filter', { params: filters });
      const data = unwrap(response);
      return { data: Array.isArray(data) ? data : (data?.data ?? []) };
    } catch (error) {
      throw handleApiError(error, 'Filtering trips');
    }
  },

  /**
   * Get trips by driver
   */
  getTripsByDriver: async (driverId) => {
    try {
      const response = await api.get(`/trips/driver/${driverId}`);
      
      if (Array.isArray(response)) {
        return response;
      }
      
      if (response && response.data && Array.isArray(response.data)) {
        return response.data;
      }
      
      if (response && response.content && Array.isArray(response.content)) {
        return response.content;
      }
      
      if (response && response.data && response.data.content && Array.isArray(response.data.content)) {
        return response.data.content;
      }
      
      return [];
    } catch (error) {
      console.error(`Error fetching trips for driver ${driverId}:`, error);
      throw error;
    }
  },

  /**
   * Get trips by vehicle
   */
  getTripsByVehicle: async (vehicleId) => {
    try {
      const response = await api.get(`/trips/vehicle/${vehicleId}`);
      
      if (Array.isArray(response)) {
        return response;
      }
      
      if (response && response.data && Array.isArray(response.data)) {
        return response.data;
      }
      
      if (response && response.content && Array.isArray(response.content)) {
        return response.content;
      }
      
      if (response && response.data && response.data.content && Array.isArray(response.data.content)) {
        return response.data.content;
      }
      
      throw new Error('Unexpected response while fetching trips for vehicle.');
    } catch (error) {
      console.error(`Error fetching trips for vehicle ${vehicleId}:`, error);
      throw error;
    }
  },

  // ============================================================
  // STATISTICS & KPIs
  // ============================================================

  /**
   * Get trip statistics
   */
  getTripStatistics: async () => {
    try {
      const response = await api.get('/trips/statistics');
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, 'Fetching trip statistics');
    }
  },

  /**
   * Get trip KPIs for date range
   */
  getTripKPIs: async (fromDate, toDate) => {
    try {
      const response = await api.get('/trips/kpi', {
        params: { from: fromDate, to: toDate },
      });
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, 'Fetching trip KPIs');
    }
  },

  // ============================================================
  // UTILITIES
  // ============================================================

  /**
   * Check if trip number exists
   */
  checkTripNumberExists: async (tripNumber) => {
    try {
      const response = await api.get(`/trips/exists/${tripNumber}`);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Checking trip number ${tripNumber}`);
    }
  },

  // ============================================================
  // DOCUMENTS
  // ============================================================

  /**
   * Upload a document for a trip
   */
  uploadTripDocument: async (tripId, documentData) => {
    try {
      const formData = new FormData();
      formData.append('file', documentData.file);
      formData.append('documentType', documentData.documentType);
      formData.append('description', documentData.description || '');

      const response = await api.post(`/trips/${tripId}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Uploading document for trip ${tripId}`);
    }
  },

  /**
   * Get trip documents
   */
  getTripDocuments: async (tripId) => {
    try {
      const response = await api.get(`/trips/${tripId}/documents`);
      const data = unwrap(response);
      return Array.isArray(data) ? data : (data?.data ?? []);
    } catch (error) {
      throw handleApiError(error, `Fetching documents for trip ${tripId}`);
    }
  },

  /**
   * Delete a trip document
   */
  deleteTripDocument: async (tripId, documentId) => {
    try {
      const response = await api.delete(`/trips/${tripId}/documents/${documentId}`);
      return unwrap(response);
    } catch (error) {
      throw handleApiError(error, `Deleting document ${documentId} for trip ${tripId}`);
    }
  },

       getTripBilling: async (tripId) => {
        const response = await api.get(`/billing/trip/${tripId}`);
        return response; // api.js already returns the response body
    },

    recalculateTripBilling: async (tripId) => {
        const response = await api.post(`/billing/trip/${tripId}/recalculate`);
        return response; // api.js already returns the response body
    },

    getLoadBilling: async (loadId) => {
        const response = await api.get(`/billing/load/${loadId}`);
        return response; // api.js already returns the response body
    },

    recalculateLoadBilling: async (loadId) => {
        const response = await api.post(`/billing/load/${loadId}/recalculate`);
        return response; // api.js already returns the response body
    },
};

// ============================================================
// INDIVIDUAL EXPORTS
// ============================================================

export const {
  getAllTrips,
  getTripById,
  createTrip,
  createTripFromDto,
  updateTrip,
  updateTripFromDto,
  deleteTrip,
  finalizeTrip,
  batchFinalizeTrips,
  getTripIncidents,
  getActiveIncidents,
  reportIncident,
  updateIncident,
  deleteIncident,
  getIncidentStats,
  searchIncidents,
  getIncidentById,
  updateIncidentStatus,
  getTripIncidentsPaginated,
  getTripsWithoutLoad,
  startTrip,
  endTrip,
  pauseTrip,
  resumeTrip,
  previewTripMetrics,
  calculateTripMetrics,
  saveTripMetrics,
  getTripMetrics,
  getTripFuelData,
  calculateTripCost,
  filterTrips,
  getTripsByDriver,
  getTripsByVehicle,
  getTripStatistics,
  getTripKPIs,
  checkTripNumberExists,
  getTripByTripNumber,
  getTripStatusHistory,
  updateTripStatus,
  cancelTrip,
  fetchAllTrips,
  fetchAllTripsFor,
  uploadTripDocument,
  getTripDocuments,
  deleteTripDocument,
} = tripService;

export default tripService;
