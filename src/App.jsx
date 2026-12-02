// src/App.jsx
import React, { Suspense, lazy, useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import { LocalizationProvider } from "@mui/x-date-pickers";
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CircularProgress, Box } from "@mui/material";

import Layout from "./components/Layout/Layout";
import PrivateRoute from "./components/Layout/PrivateRoute";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { EnumProvider } from "./contexts/EnumContext"; // ← ADD THIS
import api from "./services/api";
import "./styles/dialogs.css";

/* -------------------------------------------------------------------------- */
/* Lazy-loaded Pages (code splitting)                                          */
/* -------------------------------------------------------------------------- */
const Login = lazy(() => import("./pages/Login"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const UserProfile = lazy(() => import("./pages/UserProfile"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));

const UserList = lazy(() => import("./pages/UserList"));
const UserDetails = lazy(() => import("./pages/UserDetails"));
const UserForm = lazy(() => import("./pages/UserForm"));

const DriverList = lazy(() => import("./pages/DriverList"));
const DriverDetails = lazy(() => import("./pages/DriverDetails"));
const DriverForm = lazy(() => import("./pages/DriverForm"));
const DriverDashboard = lazy(() => import("./pages/DriverDashboard"));

const VehicleList = lazy(() => import("./pages/VehicleList"));
const VehicleDetails = lazy(() => import("./pages/VehicleDetails"));
const VehicleForm = lazy(() => import("./pages/VehicleForm"));
const VehicleDashboard = lazy(() => import("./pages/VehicleDashboard")); 

// Fuel Slip Pages
const FuelSlips = lazy(() => import("./pages/FuelSlips"));
const FuelSlipDetails = lazy(() => import("./pages/FuelSlipDetails"));
const FuelSlipForm = lazy(() => import("./pages/FuelSlipForm"));

const TripList = lazy(() => import("./pages/TripList"));
const TripDetails = lazy(() => import("./pages/TripDetails"));
const TripForm = lazy(() => import("./pages/TripForm")); // ← ADD THIS if not already



const LoadList = lazy(() => import("./pages/load/LoadList"));
const LoadDetails = lazy(() => import("./pages/load/LoadDetails"));
const LoadForm = lazy(() => import("./pages/load/LoadForm"));
const LoadMerge = lazy(() => import("./pages/load/LoadMerge"));

const CustomerList = lazy(() => import("./pages/customer/CustomerList"));
const CustomerForm = lazy(() => import("./pages/customer/CustomerForm"));
const CustomerDetails = lazy(() => import("./pages/customer/CustomerDetails"));

const FinanceDashboard = lazy(() => import("./pages/finance/FinanceDashboard"));
const BillingPage = lazy(() => import("./pages/Billing"));         
const AccountsPage = lazy(() => import("./pages/finance/AccountsPage"));
const AccountForm = lazy(() => import("./pages/finance/AccountForm"));
const AccountDetails = lazy(() => import("./pages/finance/AccountDetails"));
const ExpensesPage = lazy(() => import("./pages/finance/ExpensePage"));
const InvoicesPage = lazy(() => import("./pages/finance/InvoicePage"));
const ReceivablesPage = lazy(() => import("./pages/finance/ReceivablePage"));
const PayablesPage = lazy(() => import("./pages/finance/PayablePage"));

const PODList = lazy(() => import("./pages/PODList"));
const PodForm = lazy(() => import("./pages/PodForm"));
const PodDetails = lazy(() => import("./pages/PodDetails"));
const ScanPOD = lazy(() => import("./pages/ScanPOD"));
const DebriefPOD = lazy(() => import("./pages/DebriefPOD"));

const TripReports = lazy(() => import("./pages/TripReports"));
const TripAnalytics = lazy(() => import("./pages/TripAnalytics"));


const Logs = lazy(() => import("./pages/Logs"));
const Inventory = lazy(() => import("./pages/Inventory"));
const StockMovementForm = lazy(() => import("./pages/StockMovementForm"));
const MovementHistory = lazy(() => import("./pages/MovementHistory"));
const Reports = lazy(() => import("./pages/Reports"));
const RatesPage = lazy(() => import("./pages/RatesPage"));
const WorkOrdersPage = lazy(() => import("./pages/WorkOrdersPage"));
const ApprovalInbox = lazy(() => import("./pages/ApprovalInbox"));

/* -------------------------------------------------------------------------- */
/* Loading Fallback                                                            */
/* -------------------------------------------------------------------------- */
const LoadingFallback = () => (
  <Box sx={{
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    height: '100vh'
  }}>
    <CircularProgress />
  </Box>
);

/* -------------------------------------------------------------------------- */
/* Theme                                                                       */
/* -------------------------------------------------------------------------- */
const theme = createTheme({
  palette: {
    mode: "light",
    primary: { main: "#1976d2" },
    secondary: { main: "#dc004e" },
    background: {
      default: "#f5f7fb",
      paper: "#ffffff",
    },
    text: {
      primary: "#1f2937",
      secondary: "#475467",
    },
  },
  typography: {
    fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
    h4: { fontWeight: 700 },
    h5: { fontWeight: 700 },
    h6: { fontWeight: 700 },
  },
  shape: {
    borderRadius: 12,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: "#f5f7fb",
          color: "#1f2937",
        },
        '*': {
          boxSizing: 'border-box',
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          boxShadow: "0 4px 16px rgba(15, 23, 42, 0.06)",
          border: "1px solid rgba(15, 23, 42, 0.04)",
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          borderRadius: 12,
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        size: "small",
      },
      styleOverrides: {
        root: {
          width: '100%',
          '& .MuiInputBase-root': {
            borderRadius: 10,
            backgroundColor: '#ffffff',
            minHeight: 42,
            transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
          },
          '& .MuiOutlinedInput-root': {
            '& fieldset': {
              borderColor: '#d0d7de',
              borderWidth: 1,
            },
            '&:hover fieldset': {
              borderColor: '#90caf9',
            },
            '&.Mui-focused fieldset': {
              borderColor: '#1976d2',
              borderWidth: 2,
              boxShadow: '0 0 0 3px rgba(25, 118, 210, 0.08)',
            },
          },
          '& .MuiInputBase-input': {
            fontSize: '0.92rem',
            padding: '10.5px 14px',
            color: '#1f2937',
          },
          '& .MuiInputLabel-root': {
            color: '#475467',
            fontSize: '0.9rem',
          },
          '& .MuiInputLabel-root.Mui-focused': {
            color: '#1976d2',
          },
        },
      },
    },
    MuiFormControl: {
      styleOverrides: {
        root: {
          '& .MuiInputBase-root': {
            borderRadius: 10,
            backgroundColor: '#ffffff',
            minHeight: 42,
          },
          '& .MuiOutlinedInput-root': {
            '& fieldset': {
              borderColor: '#d0d7de',
              borderWidth: 1,
            },
            '&:hover fieldset': {
              borderColor: '#90caf9',
            },
            '&.Mui-focused fieldset': {
              borderColor: '#1976d2',
              borderWidth: 2,
              boxShadow: '0 0 0 3px rgba(25, 118, 210, 0.08)',
            },
          },
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          fontSize: '0.9rem',
          color: '#475467',
          '&.Mui-focused': {
            color: '#1976d2',
          },
        },
      },
    },
    MuiSelect: {
      styleOverrides: {
        select: {
          paddingTop: '10.5px',
          paddingBottom: '10.5px',
        },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          fontSize: '0.9rem',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          textTransform: 'none',
          fontWeight: 600,
          boxShadow: 'none',
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 16,
          border: '1px solid rgba(15, 23, 42, 0.08)',
          boxShadow: '0 20px 60px rgba(15, 23, 42, 0.18)',
          overflow: 'hidden',
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          padding: '20px 24px 12px',
          fontWeight: 700,
        },
      },
    },
    MuiDialogContent: {
      styleOverrides: {
        root: {
          padding: '16px 24px 20px',
        },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          padding: '12px 24px 20px',
          gap: 8,
        },
      },
    },
  },
});

/* -------------------------------------------------------------------------- */
/* React Query                                                                 */
/* -------------------------------------------------------------------------- */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

/* -------------------------------------------------------------------------- */
/* Session Expiry Handler Component                                            */
/* -------------------------------------------------------------------------- */
const SessionExpiryHandler = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useAuth();

  useEffect(() => {
    const handleSessionExpired = (event) => {
      console.log('Session expired event received:', event);
      api.clearToken();
      logout();

      if (location.pathname !== '/login') {
        navigate('/login?session=expired', { replace: true });
      }
    };

    window.addEventListener('sessionExpired', handleSessionExpired);

    return () => {
      window.removeEventListener('sessionExpired', handleSessionExpired);
    };
  }, [navigate, location, logout]);

  return null;
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */
const MyProfileRoute = () => {
  const { user } = useAuth();
  return user ? <UserProfile user={user} isSelfView /> : <Navigate to="/login" replace />;
};

/* -------------------------------------------------------------------------- */
/* App                                                                         */
/* -------------------------------------------------------------------------- */
function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LocalizationProvider dateAdapter={AdapterDateFns}>
          <Router>
            <AuthProvider>
              {/* ← ADD EnumProvider here */}
              <EnumProvider>
                <SessionExpiryHandler />
                <Suspense fallback={<LoadingFallback />}>
                  <Routes>
                    {/* Public Routes - Login must be first */}
                    <Route path="/login" element={<Login />} />

                    {/* Private Routes */}
                    <Route
                      path="/"
                      element={
                        <PrivateRoute>
                          <Layout />
                        </PrivateRoute>
                      }
                    >
                      {/* Dashboard */}
                      <Route index element={<Navigate to="/dashboard" replace />} />
                      <Route path="dashboard" element={<Dashboard />} />

                      {/* Profile */}
                      <Route path="me" element={<MyProfileRoute />} />
                      <Route path="users/:id" element={<UserProfile isSelfView={false} />} />

                      <Route path="/users/new" element={<UserForm mode="create" />} />
                      <Route path="/users/:id/edit" element={<UserForm mode="edit" />} />

                      {/* Settings */}
                      <Route path="settings" element={<SettingsPage />} />
                      <Route path="approvals" element={<ApprovalInbox />} />

                      {/* Users */}
                      <Route path="users" element={<UserList />} />
                      <Route path="users/:id/details" element={<UserDetails />} />

                      {/* Drivers */}
                      <Route path="drivers" element={<DriverList />} />
                      <Route path="drivers/new" element={<DriverForm />} />
                      <Route path="drivers/:id" element={<DriverDetails />} />
                      <Route path="drivers/:id/edit" element={<DriverForm />} />
                      <Route path="driverManagement/:id" element={<DriverDashboard />} />

                      {/* Vehicles */}
                      <Route path="vehicles" element={<VehicleList />} />
                      <Route path="vehicles/new" element={<VehicleForm />} />
                      <Route path="vehicles/:id" element={<VehicleDetails />} />
                      <Route path="vehicles/:id/edit" element={<VehicleForm />} />
                      <Route path="vehicleManagement/:id" element={<VehicleDashboard />} />

                      {/* Trips */}
                      <Route path="trips" element={<TripList />} />
                      <Route path="trips/:id" element={<TripDetails />} />
                      <Route path="trips/:id/finalize" element={<TripDetails />} />
                      <Route path="trips/new" element={<TripForm mode="create" />} /> {/* ← ADD THIS */}
                      <Route path="trips/:id/edit" element={<TripForm mode="edit" />} /> {/* ← ADD THIS */}
                      

                      {/* Loads */}
                      <Route path="loads" element={<LoadList />} />
                      <Route path="loads/new" element={<LoadForm />} />
                      <Route path="loads/:loadNumber" element={<LoadDetails />} />
                      <Route path="loads/merge" element={<LoadMerge />} />

                      {/* Customer */}
                      <Route path="customers" element={<CustomerList />} />
                      <Route path="customers/new" element={<CustomerForm />} />
                      <Route path="customers/:id" element={<CustomerDetails />} />
                      <Route path="customers/:id/edit" element={<CustomerForm />} />

                      {/* Rates and work orders */}
                      <Route path="rates" element={<RatesPage />} />
                      <Route path="work-orders" element={<WorkOrdersPage />} />
                      <Route path="work-orders/templates" element={<WorkOrdersPage templatesOnly />} />

                      {/* ============================================================ */}
                      {/* FUEL SLIP ROUTES */}
                      {/* ============================================================ */}
                      <Route path="fuel/slips" element={<FuelSlips />} />
                      <Route path="fuel/slips/add" element={<FuelSlipForm />} />
                      <Route path="fuel/slips/:id" element={<FuelSlipDetails />} />
                      <Route path="fuel/slips/:id/edit" element={<FuelSlipForm />} />
                      <Route path="fuel/slips/driver/:id" element={<FuelSlips />} />
                      <Route path="fuel/slips/vehicle/:id" element={<FuelSlips />} />
                      <Route path="fuel/slips/trip/:id" element={<FuelSlips />} />

                      {/* POD */}
                      <Route path="pods" element={<PODList />} />
                      <Route path="pods/new" element={<PodForm />} />
                      <Route path="pods/:id" element={<PodDetails />} />
                      <Route path="/pods/:id/edit" element={<PodForm />} />
                      <Route path="pods/trip/:tripId" element={<PODList />} />
                      <Route path="/pods/scan" element={<ScanPOD />} />
                      <Route path="/pods/:id/debrief" element={<DebriefPOD />} />

                      {/* Finance */}
                      <Route path="finance" element={<FinanceDashboard />} />
                      <Route path="billing" element={<BillingPage />} />
                      <Route path="finance/accounts" element={<AccountsPage />} />
                      <Route path="finance/accounts/new" element={<AccountForm />} />
                      <Route path="finance/accounts/:id" element={<AccountDetails />} />
                      <Route path="finance/accounts/:id/edit" element={<AccountForm />} />
                      <Route path="finance/expenses" element={<ExpensesPage />} />
                      <Route path="finance/invoices" element={<InvoicesPage />} />
                      <Route path="finance/receivables" element={<ReceivablesPage />} />
                      <Route path="finance/payables" element={<PayablesPage />} />

                      {/* Reports */}
                      <Route path="reports/trips" element={<TripReports />} />
                      <Route path="analytics/trips" element={<TripAnalytics />} />
                      <Route path="/reports" element={<Reports />} />

                      {/* Other */}
                      <Route path="logs" element={<Logs />} />
                      <Route path="inventory" element={<Inventory />} />
                      <Route path="inventory/movements" element={<MovementHistory />} />
                      <Route path="inventory/movements/new" element={<StockMovementForm />} />
                      <Route path="inventory/movements/:id" element={<StockMovementForm />} />
                    </Route>

                    {/* Fallback - Redirect to dashboard or login */}
                    <Route path="*" element={<Navigate to="/dashboard" replace />} />
                  </Routes>
                </Suspense>
              </EnumProvider>
              {/* ← END EnumProvider */}
            </AuthProvider>
          </Router>
        </LocalizationProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
