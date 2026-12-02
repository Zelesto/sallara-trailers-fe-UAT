// src/pages/finance/FinanceDashboard.jsx
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Grid,
  Card,
  CardContent,
  Typography,
  Button,
  Stack,
  Divider,
  Chip,
  LinearProgress,
  Paper,
  IconButton,
  Tooltip,
  Alert,
} from '@mui/material';
import {
  AccountBalance,
  ReceiptLong,
  Description,
  ArrowUpward,
  ArrowDownward,
  Add,
  AccountBalanceWallet,
  Paid,
  MoneyOff,
  Refresh,
} from '@mui/icons-material';
import accountService from '../../services/account';
import expenseService from '../../services/expense';
import invoiceService from '../../services/invoice';

// Import enums
import {
  PAYMENT_STATUS_OPTIONS,
} from '../../constants';

const FinanceDashboard = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summaryData, setSummaryData] = useState({
    totalAccounts: 0,
    activeAccounts: 0,
    totalBalance: 0,
    receivable: 0,
    payable: 0,
    pendingInvoices: 0,
    overdueInvoices: 0,
    monthlyExpenses: 0,
  });
  const [recentActivity, setRecentActivity] = useState([]);
  const [upcomingPayments, setUpcomingPayments] = useState([]);

  const quickActions = [
    {
      title: 'Add New Account',
      description: 'Create a new bank or vendor account',
      icon: <AccountBalance />,
      path: '/finance/accounts/new',
      color: 'primary',
    },
    {
      title: 'Record Expense',
      description: 'Log a new business expense',
      icon: <ReceiptLong />,
      path: '/finance/expenses/new',
      color: 'secondary',
    },
    {
      title: 'Create Invoice',
      description: 'Generate a new invoice',
      icon: <Description />,
      path: '/finance/invoices/new',
      color: 'success',
    },
    {
      title: 'Reconcile Accounts',
      description: 'Match statements with transactions',
      icon: <Refresh />,
      path: '/finance/reconciliations',
      color: 'warning',
    },
  ];

  useEffect(() => {
    let active = true;

    const loadFinanceData = async () => {
      setLoading(true);
      setError('');
      try {
        const [accounts, invoicePage, invoiceStats, expenses] = await Promise.all([
          accountService.getAllAccounts(),
          invoiceService.getAllInvoices({ page: 0, size: 50, sort: 'invoiceDate,desc' }),
          invoiceService.getInvoiceStats(),
          expenseService.getAllExpenses(),
        ]);
        if (!Array.isArray(accounts) || !Array.isArray(invoicePage.content) || !Array.isArray(expenses)) {
          throw new Error('The finance service returned an invalid response.');
        }

        const amount = (value) => {
          const parsed = Number(value);
          return Number.isFinite(parsed) ? parsed : 0;
        };
        const activeAccounts = accounts.filter((account) => String(account.status || '').toUpperCase() === 'ACTIVE');
        const currentMonth = new Date().toISOString().slice(0, 7);
        const pendingExpenses = expenses.filter((expense) => {
          const status = String(expense.approvalStatus || expense.status || '').toUpperCase();
          return !['PAID', 'CANCELLED', 'REJECTED'].includes(status);
        });
        const monthlyExpenses = expenses
          .filter((expense) => String(expense.expenseDate || '').startsWith(currentMonth))
          .reduce((sum, expense) => sum + amount(expense.amount), 0);

        const activity = [
          ...invoicePage.content.map((invoice) => ({
            id: `invoice-${invoice.id}`,
            type: 'invoice',
            description: `${invoice.invoiceNumber || 'Invoice'}${invoice.customerName ? ` - ${invoice.customerName}` : ''}`,
            amount: amount(invoice.totalAmount),
            date: invoice.invoiceDate || invoice.createdAt,
            status: invoice.status || 'UNKNOWN',
          })),
          ...expenses.map((expense) => ({
            id: `expense-${expense.id}`,
            type: 'expense',
            description: `${expense.expenseNumber || 'Expense'}${expense.description ? ` - ${expense.description}` : ''}`,
            amount: -amount(expense.amount),
            date: expense.expenseDate || expense.createdAt,
            status: expense.approvalStatus || expense.status || 'UNKNOWN',
          })),
        ].sort((left, right) => new Date(right.date || 0) - new Date(left.date || 0)).slice(0, 8);

        if (active) {
          setSummaryData({
            totalAccounts: accounts.length,
            activeAccounts: activeAccounts.length,
            totalBalance: activeAccounts.reduce((sum, account) => sum + amount(account.balance), 0),
            receivable: amount(invoiceStats.totalOutstanding),
            payable: pendingExpenses.reduce((sum, expense) => sum + amount(expense.amount), 0),
            pendingInvoices: amount(invoiceStats.pendingCount) + amount(invoiceStats.sentCount),
            overdueInvoices: amount(invoiceStats.overdueCount),
            monthlyExpenses,
          });
          setRecentActivity(activity);
          setUpcomingPayments(pendingExpenses
            .slice()
            .sort((left, right) => new Date(right.expenseDate || 0) - new Date(left.expenseDate || 0))
            .slice(0, 3));
        }
      } catch (requestError) {
        if (active) setError(requestError.response?.data?.message || requestError.message || 'Unable to load finance data.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadFinanceData();
    return () => {
      active = false;
    };
  }, []);

  const formatCurrency = (value) => new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

  // Helper to get status display
  const getStatusDisplay = (status) => {
    const normalizedStatus = String(status || 'UNKNOWN').toUpperCase();
    const option = PAYMENT_STATUS_OPTIONS.find(s => s.value === normalizedStatus);
    return option?.label || normalizedStatus;
  };

  const getStatusColor = (status) => {
    const option = PAYMENT_STATUS_OPTIONS.find(s => s.value === String(status || 'UNKNOWN').toUpperCase());
    return option?.color || 'default';
  };

  return (
    <Box sx={{ p: 3 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
        <Typography variant="h4" fontWeight={600}>
          Finance Dashboard
        </Typography>
        <Stack direction="row" spacing={2}>
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={() => navigate('/finance/accounts/new')}
          >
            New Transaction
          </Button>
        </Stack>
      </Box>
      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {/* Main Action Cards - "You Pay Me" & "I Pay You" */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={6}>
          <Card
            sx={{
              height: '100%',
              cursor: 'pointer',
              transition: 'transform 0.2s, box-shadow 0.2s',
              '&:hover': {
                transform: 'translateY(-4px)',
                boxShadow: 6,
              }
            }}
            onClick={() => navigate('/finance/receivables')}
          >
            <CardContent sx={{ p: 4, textAlign: 'center' }}>
              <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
                <Box sx={{
                  width: 80,
                  height: 80,
                  borderRadius: '50%',
                  bgcolor: 'success.light',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <ArrowDownward sx={{ fontSize: 40, color: 'success.contrastText' }} />
                </Box>
              </Box>
              <Typography variant="h5" gutterBottom fontWeight={600}>
                You Pay Me
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
                Accounts Receivable
              </Typography>
              <Typography variant="h4" color="success.main" fontWeight={700}>
                {formatCurrency(summaryData.receivable)}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Amounts owed to you
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card
            sx={{
              height: '100%',
              cursor: 'pointer',
              transition: 'transform 0.2s, box-shadow 0.2s',
              '&:hover': {
                transform: 'translateY(-4px)',
                boxShadow: 6,
              }
            }}
            onClick={() => navigate('/finance/payables')}
          >
            <CardContent sx={{ p: 4, textAlign: 'center' }}>
              <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
                <Box sx={{
                  width: 80,
                  height: 80,
                  borderRadius: '50%',
                  bgcolor: 'error.light',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <ArrowUpward sx={{ fontSize: 40, color: 'error.contrastText' }} />
                </Box>
              </Box>
              <Typography variant="h5" gutterBottom fontWeight={600}>
                I Pay You
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
                Accounts Payable
              </Typography>
              <Typography variant="h4" color="error.main" fontWeight={700}>
                {formatCurrency(summaryData.payable)}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Amounts you owe
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography color="text.secondary" gutterBottom variant="body2">
                Total Balance
              </Typography>
              <Typography variant="h5" fontWeight={600}>
                {formatCurrency(summaryData.totalBalance)}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Across active accounts
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography color="text.secondary" gutterBottom variant="body2">
                Active Accounts
              </Typography>
              <Typography variant="h5" fontWeight={600}>
                {summaryData.activeAccounts}/{summaryData.totalAccounts}
              </Typography>
              <LinearProgress
                variant="determinate"
                value={summaryData.totalAccounts ? (summaryData.activeAccounts / summaryData.totalAccounts) * 100 : 0}
                sx={{ mt: 1 }}
              />
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography color="text.secondary" gutterBottom variant="body2">
                Pending Invoices
              </Typography>
              <Typography variant="h5" fontWeight={600}>
                {summaryData.pendingInvoices}
              </Typography>
              <Typography variant="body2" color="warning.main" sx={{ mt: 1 }}>
                {summaryData.overdueInvoices} overdue
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography color="text.secondary" gutterBottom variant="body2">
                Monthly Expenses
              </Typography>
              <Typography variant="h5" fontWeight={600}>
                {formatCurrency(summaryData.monthlyExpenses)}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Current calendar month
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Quick Actions */}
      <Typography variant="h6" gutterBottom sx={{ mb: 2 }}>
        Quick Actions
      </Typography>
      <Grid container spacing={2} sx={{ mb: 4 }}>
        {quickActions.map((action, index) => (
          <Grid item xs={12} sm={6} md={3} key={index}>
            <Card
              sx={{
                cursor: 'pointer',
                '&:hover': {
                  boxShadow: 4,
                }
              }}
              onClick={() => navigate(action.path)}
            >
              <CardContent sx={{ textAlign: 'center' }}>
                <Box sx={{ color: `${action.color}.main`, mb: 1 }}>
                  {action.icon}
                </Box>
                <Typography variant="subtitle1" fontWeight={600}>
                  {action.title}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {action.description}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Recent Activity */}
      <Grid container spacing={3}>
        <Grid item xs={12} md={8}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                <Typography variant="h6">
                  Recent Activity
                </Typography>
                <Button size="small" onClick={() => navigate('/finance/transactions')}>
                  View All
                </Button>
              </Box>
              <Stack spacing={2}>
                {recentActivity.length === 0 && (
                  <Typography color="text.secondary">No finance activity is available.</Typography>
                )}
                {recentActivity.map((activity) => (
                  <Box key={activity.id} sx={{ display: 'flex', alignItems: 'center', p: 1 }}>
                    <Box sx={{ mr: 2 }}>
                      {activity.type === 'invoice' && <Description color="primary" />}
                      {activity.type === 'expense' && <MoneyOff color="error" />}
                      {activity.type === 'payment' && <Paid color="success" />}
                      {activity.type === 'account' && <AccountBalanceWallet color="info" />}
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body2">
                        {activity.description}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {activity.date}
                      </Typography>
                    </Box>
                    <Box sx={{ textAlign: 'right' }}>
                      <Typography
                        variant="body2"
                        fontWeight={600}
                        color={activity.amount > 0 ? 'success.main' : activity.amount < 0 ? 'error.main' : 'text.primary'}
                      >
                        {activity.amount !== 0 ? formatCurrency(Math.abs(activity.amount)) : '-'}
                      </Typography>
                      <Chip
                        label={getStatusDisplay(activity.status)}
                        size="small"
                        color={getStatusColor(activity.status)}
                      />
                    </Box>
                  </Box>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Upcoming Payments */}
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Pending Expenses</Typography>
              <Stack spacing={2}>
                {upcomingPayments.length === 0 && (
                  <Typography color="text.secondary">No pending expenses are recorded.</Typography>
                )}
                {upcomingPayments.map((expense) => (
                  <Box key={expense.id} sx={{ p: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                    <Typography variant="body2" fontWeight={600}>
                      {expense.expenseNumber || expense.description || 'Expense'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Recorded: {expense.expenseDate || 'Date not provided'}
                    </Typography>
                    <Typography variant="body2" fontWeight={600} color="error.main" sx={{ mt: 1 }}>
                      {formatCurrency(expense.amount)}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default FinanceDashboard;
