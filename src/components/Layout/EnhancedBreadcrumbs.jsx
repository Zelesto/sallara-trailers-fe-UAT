import React from 'react';
import { Breadcrumbs as MuiBreadcrumbs, Link, Typography, Box } from '@mui/material';
import { Home, NavigateNext } from '@mui/icons-material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';

const isOpaqueIdentifier = (value) => /^\d+$/.test(value)
  || /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

const resolveEntity = (segments) => {
  const first = segments[0];
  const second = segments[1];
  const third = segments[2];

  if (['drivers', 'driverManagement'].includes(first)) {
    return { type: 'driver', id: second, index: 1, endpoint: '/drivers/' };
  }
  if (first === 'users') {
    return { type: 'user', id: second, index: 1, endpoint: '/users/' };
  }
  if (['vehicles', 'vehicleManagement'].includes(first)) {
    return { type: 'vehicle', id: second, index: 1, endpoint: '/vehicles/' };
  }
  if (first === 'trips') {
    return { type: 'trip', id: second, index: 1, endpoint: '/trips/' };
  }
  if (first === 'customers') {
    return { type: 'customer', id: second, index: 1, endpoint: '/customers/' };
  }
  if (first === 'loads') {
    return { type: 'load', id: second, index: 1, endpoint: '/loads/' };
  }
  if (first === 'fuel' && second === 'slips') {
    const relatedType = ['driver', 'vehicle', 'trip'].includes(third) ? third : 'fuelSlip';
    const idIndex = relatedType === 'fuelSlip' ? 2 : 3;
    const endpoints = {
      driver: '/drivers/',
      vehicle: '/vehicles/',
      trip: '/trips/',
      fuelSlip: '/fuel/slips/',
    };
    return { type: relatedType, id: segments[idIndex], index: idIndex, endpoint: endpoints[relatedType] };
  }
  if (first === 'pods') {
    const isTripPath = second === 'trip';
    return {
      type: isTripPath ? 'trip' : 'pod',
      id: segments[isTripPath ? 2 : 1],
      index: isTripPath ? 2 : 1,
      endpoint: isTripPath ? '/trips/' : '/pods/',
    };
  }
  if (first === 'finance' && ['accounts', 'expenses', 'invoices'].includes(second)) {
    const endpoint = { accounts: '/accounts/', expenses: '/expenses/', invoices: '/invoices/' }[second];
    return { type: second.slice(0, -1), id: third, index: 2, endpoint };
  }
  if (first === 'inventory' && second === 'movements') {
    return { type: 'movement', id: third, index: 2, endpoint: '/inventory/movements/' };
  }
  return null;
};

const getReadableName = (type, response) => {
  const data = response?.data ?? response;
  const fullName = [data?.firstName, data?.lastName].filter(Boolean).join(' ');
  const names = {
    driver: fullName || data?.fullName || data?.name,
    user: fullName || data?.username || data?.email,
    vehicle: data?.registrationNumber || data?.vehicleRegistration || data?.fleetNumber,
    trip: data?.tripNumber || data?.referenceNumber
      || [data?.originLocation, data?.destinationLocation].filter(Boolean).join(' to '),
    customer: data?.customerName || data?.name || data?.companyName || data?.customerCode,
    load: data?.loadNumber || data?.referenceNumber,
    fuelSlip: data?.slipNumber || data?.referenceNumber || data?.invoiceNumber,
    pod: data?.podNumber || data?.referenceNumber || data?.documentNumber,
    account: data?.accountName || data?.accountNumber || data?.name,
    expense: data?.expenseNumber || data?.referenceNumber || data?.description,
    invoice: data?.invoiceNumber || data?.referenceNumber,
    movement: data?.referenceNumber || data?.transactionNumber || data?.itemName,
  };
  return names[type] || '';
};

const breadcrumbLabels = {
  dashboard: 'Dashboard',
  me: 'My Profile',
  users: 'User Management',
  drivers: 'Drivers',
  driverManagement: 'Driver Management',
  vehicles: 'Vehicles',
  vehicleManagement: 'Vehicle Management',
  customers: 'Customers',
  loads: 'Loads',
  trips: 'Trips',
  fuel: 'Fuel Management',
  slips: 'Fuel Slips',
  pods: 'Proof of Delivery',
  inventory: 'Inventory',
  movements: 'Stock Movements',
  finance: 'Finance',
  accounts: 'Accounts',
  expenses: 'Expenses',
  invoices: 'Invoices',
  new: 'Add New',
  edit: 'Edit',
  settings: 'Settings',
  reports: 'Reports & Analytics',
  roles: 'Roles & Permissions',
  billing: 'Billing & Invoices',
  audit: 'Logs & Audits',
  logs: 'Logs & Audits',
  locations: 'Locations',
  details: 'Details',
};

const EnhancedBreadcrumbs = () => {
  const location = useLocation();
  const segments = location.pathname.split('/').filter(Boolean);
  const entity = resolveEntity(segments);
  const shouldFetchEntity = entity?.id && isOpaqueIdentifier(entity.id);
  const { data: entityData } = useQuery({
    queryKey: ['breadcrumbEntity', entity?.type, entity?.id],
    queryFn: async () => {
      const response = await api.get(`${entity.endpoint}${encodeURIComponent(entity.id)}`);
      return response.data;
    },
    enabled: Boolean(shouldFetchEntity),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  if (location.pathname === '/login') return null;

  return (
    <Box sx={{ mb: 3, px: 1 }}>
      <MuiBreadcrumbs
        separator={<NavigateNext fontSize="small" />}
        aria-label="breadcrumb"
        sx={{
          '& .MuiBreadcrumbs-ol': { flexWrap: 'nowrap', overflow: 'hidden' },
          '& .MuiBreadcrumbs-li': {
            maxWidth: '200px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          },
        }}
      >
        <Link
          component={RouterLink}
          to="/dashboard"
          sx={{
            display: 'flex',
            alignItems: 'center',
            color: 'text.secondary',
            textDecoration: 'none',
            '&:hover': { color: 'primary.main', textDecoration: 'underline' },
          }}
        >
          <Home sx={{ mr: 0.5, fontSize: '1rem' }} />
          Home
        </Link>

        {segments.map((segment, index) => {
          const to = `/${segments.slice(0, index + 1).join('/')}`;
          const isEntityId = entity?.index === index && isOpaqueIdentifier(segment);
          let name = breadcrumbLabels[segment] || segment.replace(/_/g, ' ');

          if (isEntityId) {
            name = getReadableName(entity.type, entityData) || 'Details';
          } else if (entity?.type === 'load' && index === entity.index) {
            name = `Load ${segment}`;
          } else if (isOpaqueIdentifier(segment)) {
            return null;
          }

          return index === segments.length - 1 ? (
            <Typography
              key={to}
              color="text.primary"
              sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              title={name}
            >
              {name}
            </Typography>
          ) : (
            <Link
              key={to}
              component={RouterLink}
              to={to}
              sx={{
                color: 'text.secondary',
                textDecoration: 'none',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                '&:hover': { color: 'primary.main', textDecoration: 'underline' },
              }}
              title={name}
            >
              {name}
            </Link>
          );
        })}
      </MuiBreadcrumbs>
    </Box>
  );
};

export default EnhancedBreadcrumbs;
