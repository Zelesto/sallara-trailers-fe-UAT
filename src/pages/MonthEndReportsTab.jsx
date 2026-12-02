import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { Download,  Visibility } from '@mui/icons-material';
import { useAuth } from '../contexts/AuthContext';
import { reportService } from '../services/reportService';
import api from '../services/api';

const SECTION_LABELS = {
  inventory: 'Inventory',
  expenses: 'Expenses',
  fuel: 'Fuel',
  trips: 'Trips',
  'driver-hours': 'Driver hours',
};

const formatDate = (date) => {
  if (!date || Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const defaultPeriod = () => {
  const today = new Date();
  return {
    start: new Date(today.getFullYear(), today.getMonth() - 1, 1),
    end: new Date(today.getFullYear(), today.getMonth(), 0),
  };
};

const roleNames = (user) => new Set((user?.roles || [])
  .map((role) => (typeof role === 'string' ? role : role?.name))
  .filter(Boolean)
  .map((role) => role.replace(/^ROLE_/, '').toUpperCase()));

const printHtml = (html) => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('Allow pop-ups to print or save this report as PDF');
  printWindow.addEventListener('load', () => {
    printWindow.focus();
    printWindow.print();
  }, { once: true });
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
};

const normalizeOptions = (payload) => {
  const data = payload?.data ?? payload;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.content)) return data.content;
  if (Array.isArray(data?.data)) return data.data;
  throw new Error('Entity lookup returned an invalid response.');
};

const optionLabel = (option, type) => {
  if (type === 'driver') {
    return [option.firstName || option.first_name, option.lastName || option.last_name].filter(Boolean).join(' ')
      || option.fullName || option.name || option.licenseNumber || option.license_number || 'Driver details unavailable';
  }
  if (type === 'vehicle') {
    return option.registrationNumber || option.registration_number || option.regNumber || option.fleetNumber || 'Vehicle details unavailable';
  }
  if (type === 'trip') return option.tripNumber || option.trip_number || option.referenceNumber || 'Trip details unavailable';
  if (type === 'customer') return option.name || option.customerName || option.customer_name || option.customerCode || 'Customer details unavailable';
  return option.name || option.locationName || option.code || 'Location details unavailable';
};

const MonthEndReportsTab = ({ onPreview, setError, showSuccess, busy }) => {
  const { user } = useAuth();
  const roles = useMemo(() => roleNames(user), [user]);
  const availableSections = useMemo(() => {
    if (roles.has('SUPER_ADMIN') || roles.has('MANAGER')) return Object.keys(SECTION_LABELS);
    const sections = new Set();
    if (roles.has('FINANCE')) ['expenses', 'fuel', 'trips'].forEach((section) => sections.add(section));
    if (roles.has('INVENTORY')) sections.add('inventory');
    if (roles.has('DISPATCHER')) ['fuel', 'trips', 'driver-hours'].forEach((section) => sections.add(section));
    if (roles.has('DRIVER')) ['trips', 'driver-hours'].forEach((section) => sections.add(section));
    return [...sections];
  }, [roles]);

  const initialPeriod = useMemo(defaultPeriod, []);
  const [period, setPeriod] = useState(initialPeriod);
  const [section, setSection] = useState('all');
  const [filters, setFilters] = useState({
    category: '',
    status: '',
    approvalStatus: '',
    search: '',
    fuelType: '',
    activityType: '',
    driverId: '',
    vehicleId: '',
    tripId: '',
    customerId: '',
    locationId: '',
    finalized: '',
  });
  const [downloading, setDownloading] = useState(false);
  const [entityOptions, setEntityOptions] = useState({
    drivers: [],
    vehicles: [],
    trips: [],
    customers: [],
    locations: [],
  });
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    let active = true;
    const endpoints = {
      drivers: '/drivers',
      vehicles: '/vehicles',
      trips: '/trips',
      customers: '/customers',
      locations: '/inventory/locations',
    };

    Promise.all(Object.entries(endpoints).map(async ([key, endpoint]) => {
      try {
        const response = await api.get(endpoint);
        return [key, normalizeOptions(response.data), null];
      } catch (error) {
        return [key, [], error];
      }
    })).then((results) => {
      if (!active) return;
      const options = {};
      const failedLookups = [];
      results.forEach(([key, values, lookupFailure]) => {
        options[key] = values;
        if (lookupFailure) failedLookups.push(key);
      });
      setEntityOptions(options);
      setLookupError(failedLookups.length
        ? `Some entity filters could not be loaded: ${failedLookups.join(', ')}.`
        : '');
    });

    return () => {
      active = false;
    };
  }, []);

  const handleFilterChange = (key) => (event) => {
    setFilters((current) => ({ ...current, [key]: event.target.value }));
  };

  const buildParams = () => {
    const params = {
      startDate: formatDate(period.start),
      endDate: formatDate(period.end),
      section,
    };
    const applicableFilters = section === 'all'
      ? ['search', 'driverId', 'vehicleId', 'tripId']
      : {
        inventory: ['category', 'status', 'search', 'locationId'],
        expenses: ['category', 'status', 'approvalStatus', 'search', 'driverId', 'vehicleId', 'tripId'],
        fuel: ['status', 'search', 'fuelType', 'driverId', 'vehicleId', 'tripId', 'finalized'],
        trips: ['status', 'driverId', 'vehicleId', 'tripId', 'customerId'],
        'driver-hours': ['status', 'driverId', 'activityType'],
      }[section];
    applicableFilters.forEach((key) => {
      const value = filters[key];
      if (value !== '' && value !== null && value !== undefined) params[key] = value;
    });
    ['driverId', 'vehicleId', 'tripId', 'customerId', 'locationId'].forEach((key) => {
      if (params[key]) params[key] = Number(params[key]);
    });
    if (params.finalized !== undefined) params.finalized = params.finalized === 'true';
    return params;
  };

  const createPreviewReport = () => {
    const params = buildParams();
    let html;
    return {
      title: 'Month-end report',
      buildHtml: async () => {
        html = await reportService.generateMonthEndPreview(params);
        return html;
      },
      buildPdf: async () => {
        if (!html) html = await reportService.generateMonthEndPreview(params);
        printHtml(html);
      },
    };
  };

  const downloadExcel = async () => {
    setError(null);
    setDownloading(true);
    try {
      await reportService.downloadMonthEndExcel(buildParams());
      showSuccess('Month-end Excel workbook downloaded');
    } catch (error) {
      setError(error?.response?.data?.message || error?.message || 'Failed to download the Excel workbook');
    } finally {
      setDownloading(false);
    }
  };

  const canFilterByDriver = !roles.has('DRIVER')
    || roles.has('SUPER_ADMIN') || roles.has('MANAGER') || roles.has('DISPATCHER');
  const sectionFilter = (...sections) => sections.includes(section);
  const entityFilter = (key, options, label, filterKey) => (
    <Autocomplete
      options={options}
      value={options.find((option) => String(option.id) === String(filters[filterKey])) || null}
      getOptionLabel={(option) => optionLabel(option, key)}
      isOptionEqualToValue={(option, value) => String(option.id) === String(value.id)}
      onChange={(_, option) => setFilters((current) => ({ ...current, [filterKey]: option?.id ?? '' }))}
      renderInput={(params) => <TextField {...params} fullWidth size="small" label={label} />}
    />
  );

  return (
    <Box>
      <Paper sx={{ p: 2, mb: 2, borderRadius: 2, border: '1px solid #ECECEC' }}>
        <Typography variant="subtitle1" fontWeight={700} gutterBottom>
          Month-end report
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Build a period report with combined filters. Access is limited to the report sections allowed for your role.
        </Typography>

        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={6} md={3}>
            <DatePicker
              label="From"
              value={period.start}
              onChange={(start) => setPeriod((current) => ({ ...current, start }))}
              slotProps={{ textField: { fullWidth: true, size: 'small' } }}
            />
          </Grid>
          {lookupError && <Grid item xs={12}><Alert severity="warning">{lookupError}</Alert></Grid>}
          <Grid item xs={12} sm={6} md={3}>
            <DatePicker
              label="To"
              value={period.end}
              onChange={(end) => setPeriod((current) => ({ ...current, end }))}
              slotProps={{ textField: { fullWidth: true, size: 'small' } }}
            />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <FormControl fullWidth size="small">
              <InputLabel>Report section</InputLabel>
              <Select value={section} label="Report section" onChange={(event) => setSection(event.target.value)}>
                <MenuItem value="all">All sections available to me</MenuItem>
                {availableSections.map((value) => (
                  <MenuItem key={value} value={value}>{SECTION_LABELS[value]}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          {(section === 'all' || sectionFilter('inventory', 'expenses', 'fuel')) && (
            <Grid item xs={12} sm={6} md={3}>
              <TextField fullWidth size="small" label="Search" value={filters.search} onChange={handleFilterChange('search')} />
            </Grid>
          )}
          {sectionFilter('inventory', 'expenses') && (
            <Grid item xs={12} sm={6} md={3}>
              <TextField fullWidth size="small" label="Category" value={filters.category} onChange={handleFilterChange('category')} />
            </Grid>
          )}
          {section !== 'all' && section !== 'inventory' && (
            <Grid item xs={12} sm={6} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Status"
                value={filters.status}
                onChange={handleFilterChange('status')}
                placeholder="Use the status value used in your records"
              />
            </Grid>
          )}
          {section === 'inventory' && (
            <Grid item xs={12} sm={6} md={3}>
              <FormControl fullWidth size="small">
                <InputLabel>Stock status</InputLabel>
                <Select value={filters.status} label="Stock status" onChange={handleFilterChange('status')}>
                  <MenuItem value="">All stock statuses</MenuItem>
                  <MenuItem value="IN_STOCK">In stock</MenuItem>
                  <MenuItem value="LOW_STOCK">Low stock</MenuItem>
                  <MenuItem value="OUT_OF_STOCK">Out of stock</MenuItem>
                  <MenuItem value="BELOW_REORDER">Below reorder level</MenuItem>
                  <MenuItem value="DAMAGED">Damaged</MenuItem>
                  <MenuItem value="HISTORY_INCOMPLETE">History incomplete</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          )}
          {section === 'expenses' && (
            <Grid item xs={12} sm={6} md={3}>
              <TextField fullWidth size="small" label="Approval status" value={filters.approvalStatus} onChange={handleFilterChange('approvalStatus')} />
            </Grid>
          )}
          {section === 'fuel' && (
            <Grid item xs={12} sm={6} md={3}>
              <TextField fullWidth size="small" label="Fuel type" value={filters.fuelType} onChange={handleFilterChange('fuelType')} />
            </Grid>
          )}
          {section !== 'all' && canFilterByDriver && sectionFilter('expenses', 'fuel', 'trips', 'driver-hours') && (
            <Grid item xs={12} sm={6} md={3}>
              {entityFilter('driver', entityOptions.drivers, 'Driver', 'driverId')}
            </Grid>
          )}
          {sectionFilter('expenses', 'fuel', 'trips') && (
            <Grid item xs={12} sm={6} md={3}>
              {entityFilter('vehicle', entityOptions.vehicles, 'Vehicle', 'vehicleId')}
            </Grid>
          )}
          {sectionFilter('expenses', 'fuel', 'trips') && (
            <Grid item xs={12} sm={6} md={3}>
              {entityFilter('trip', entityOptions.trips, 'Trip', 'tripId')}
            </Grid>
          )}
          {section === 'all' && (
            <>
              {canFilterByDriver && (
                <Grid item xs={12} sm={6} md={3}>
                  {entityFilter('driver', entityOptions.drivers, 'Driver', 'driverId')}
                </Grid>
              )}
              <Grid item xs={12} sm={6} md={3}>
                {entityFilter('vehicle', entityOptions.vehicles, 'Vehicle', 'vehicleId')}
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                {entityFilter('trip', entityOptions.trips, 'Trip', 'tripId')}
              </Grid>
            </>
          )}
          {section === 'trips' && (
            <Grid item xs={12} sm={6} md={3}>
              {entityFilter('customer', entityOptions.customers, 'Customer', 'customerId')}
            </Grid>
          )}
          {section === 'inventory' && (
            <Grid item xs={12} sm={6} md={3}>
              {entityFilter('location', entityOptions.locations, 'Inventory location', 'locationId')}
            </Grid>
          )}
          {section === 'driver-hours' && (
            <Grid item xs={12} sm={6} md={3}>
              <TextField fullWidth size="small" label="Driver activity" value={filters.activityType} onChange={handleFilterChange('activityType')} />
            </Grid>
          )}
          {section === 'fuel' && (
            <Grid item xs={12} sm={6} md={3}>
              <FormControl fullWidth size="small">
                <InputLabel>Fuel slip status</InputLabel>
                <Select value={filters.finalized} label="Fuel slip status" onChange={handleFilterChange('finalized')}>
                  <MenuItem value="">All</MenuItem>
                  <MenuItem value="true">Finalized</MenuItem>
                  <MenuItem value="false">Open</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          )}
        </Grid>

        <Stack direction="row" spacing={1} sx={{ mt: 2 }} flexWrap="wrap">
          <Button
            variant="contained"
            startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <Visibility />}
            onClick={() => onPreview(createPreviewReport())}
            disabled={busy || !formatDate(period.start) || !formatDate(period.end) || period.start > period.end}
          >
            Preview
          </Button>
          <Button
            variant="outlined"
            startIcon={downloading ? <CircularProgress size={16} /> : <Download />}
            onClick={downloadExcel}
            disabled={downloading || busy || !formatDate(period.start) || !formatDate(period.end) || period.start > period.end}
          >
            Excel workbook
          </Button>
        </Stack>
      </Paper>
      {availableSections.length === 0 && (
        <Alert severity="warning">Your account is not assigned access to any report sections.</Alert>
      )}
      <Alert severity="info">
        Inventory quantities before the history baseline may be estimates. The report flags items whose history is incomplete.
      </Alert>
    </Box>
  );
};

export default MonthEndReportsTab;
