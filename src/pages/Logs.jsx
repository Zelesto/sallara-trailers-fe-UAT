import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  CalendarMonth,
  Download,
  History as HistoryIcon,
  Person,
  Search,
  Security,
  Visibility,
} from '@mui/icons-material';
import api from '../services/api';

const PAGE_SIZE = 50;

const formatTimestamp = (value) => {
  if (!value) return 'Unknown time';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const getOutcome = (status) => (status >= 400 ? 'failed' : 'successful');

const getActionLabel = (method) => {
  switch (method) {
    case 'GET':
      return 'Viewed';
    case 'POST':
      return 'Submitted';
    case 'PUT':
    case 'PATCH':
      return 'Updated';
    case 'DELETE':
      return 'Deleted';
    default:
      return method || 'Activity';
  }
};

const humanize = (value) => (value || 'Other').replace(/[-_]/g, ' ');

const escapeCsv = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

const Logs = () => {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('all');
  const [selectedLog, setSelectedLog] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    api.get('/audit-logs', { params: { page, size: PAGE_SIZE } })
      .then(({ data }) => {
        if (!data || !Array.isArray(data.content)) {
          throw new Error('The audit service returned an invalid response.');
        }
        if (active) {
          setLogs(data.content);
          setTotal(Number(data.totalElements) || 0);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message || 'Unable to load audit records.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page]);

  const filteredLogs = useMemo(() => logs.filter((log) => {
    const text = [
      log.actorName,
      log.username,
      log.userRole,
      log.actionType,
      log.module,
      log.entityType,
      log.endpoint,
      log.responseStatus,
    ].filter(Boolean).join(' ').toLowerCase();
    const matchesSearch = text.includes(searchQuery.trim().toLowerCase());
    const matchesOutcome = outcomeFilter === 'all' || getOutcome(log.responseStatus) === outcomeFilter;
    return matchesSearch && matchesOutcome;
  }), [logs, outcomeFilter, searchQuery]);

  const handleExport = () => {
    const headers = ['Timestamp', 'Actor', 'Role', 'Action', 'Module', 'Resource', 'Endpoint', 'Status'];
    const rows = filteredLogs.map((log) => [
      formatTimestamp(log.createdAt),
      log.actorName || log.username || 'Unknown account',
      log.userRole,
      getActionLabel(log.actionType),
      humanize(log.module),
      humanize(log.entityType),
      log.endpoint,
      log.responseStatus,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
    const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.URL.revokeObjectURL(url);
  };

  const successfulCount = logs.filter((log) => getOutcome(log.responseStatus) === 'successful').length;
  const failedCount = logs.length - successfulCount;

  return (
    <Box sx={{ flexGrow: 1, p: 3 }}>
      <Grid container spacing={3}>
        <Grid item xs={12}>
          <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
            <Typography variant="h4" gutterBottom>
              <HistoryIcon sx={{ mr: 2, verticalAlign: 'middle' }} />
              Audit Trail
            </Typography>
            <Button variant="contained" startIcon={<Download />} onClick={handleExport} disabled={!filteredLogs.length}>
              Export
            </Button>
          </Box>
        </Grid>

        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Box sx={{ borderBottom: 1, borderColor: 'divider', pb: 2 }}>
                <Chip icon={<Security />} label="Authenticated application activity" variant="outlined" />
              </Box>

              <Grid container spacing={2} sx={{ mt: 1, mb: 3 }}>
                <Grid item xs={12} md={8}>
                  <TextField
                    fullWidth
                    placeholder="Search users, actions, or resources"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    InputProps={{ startAdornment: <InputAdornment position="start"><Search /></InputAdornment> }}
                  />
                </Grid>
                <Grid item xs={12} md={4}>
                  <FormControl fullWidth>
                    <InputLabel>Outcome</InputLabel>
                    <Select value={outcomeFilter} label="Outcome" onChange={(event) => setOutcomeFilter(event.target.value)}>
                      <MenuItem value="all">All outcomes</MenuItem>
                      <MenuItem value="successful">Successful</MenuItem>
                      <MenuItem value="failed">Failed</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
              </Grid>

              {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

              {!error && (
                <>
                  <Grid container spacing={2} sx={{ mb: 3 }}>
                    <Grid item xs={12} sm={4}>
                      <Paper sx={{ p: 2, textAlign: 'center' }}>
                        <Typography variant="h6">{total}</Typography>
                        <Typography variant="body2" color="text.secondary">Total recorded events</Typography>
                      </Paper>
                    </Grid>
                    <Grid item xs={6} sm={4}>
                      <Paper sx={{ p: 2, textAlign: 'center' }}>
                        <Typography variant="h6" color="success.main">{successfulCount}</Typography>
                        <Typography variant="body2" color="text.secondary">Successful on this page</Typography>
                      </Paper>
                    </Grid>
                    <Grid item xs={6} sm={4}>
                      <Paper sx={{ p: 2, textAlign: 'center' }}>
                        <Typography variant="h6" color="error.main">{failedCount}</Typography>
                        <Typography variant="body2" color="text.secondary">Failed on this page</Typography>
                      </Paper>
                    </Grid>
                  </Grid>

                  <TableContainer component={Paper} sx={{ maxHeight: 600 }}>
                    <Table stickyHeader>
                      <TableHead>
                        <TableRow>
                          <TableCell>Timestamp</TableCell>
                          <TableCell>Actor</TableCell>
                          <TableCell>Action</TableCell>
                          <TableCell>Resource</TableCell>
                          <TableCell>Outcome</TableCell>
                          <TableCell align="right">Details</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {loading && (
                          <TableRow><TableCell colSpan={6} align="center">Loading audit records...</TableCell></TableRow>
                        )}
                        {!loading && filteredLogs.map((log) => {
                          const outcome = getOutcome(log.responseStatus);
                          return (
                            <TableRow key={log.auditUuid || log.id} hover>
                              <TableCell>
                                <Box display="flex" alignItems="center">
                                  <CalendarMonth sx={{ mr: 1, color: 'text.secondary' }} />
                                  {formatTimestamp(log.createdAt)}
                                </Box>
                              </TableCell>
                              <TableCell>
                                <Box display="flex" alignItems="center">
                                  <Person sx={{ mr: 1, color: 'text.secondary' }} />
                                  <Box>
                                    <Typography variant="body2">{log.actorName || log.username || 'Unknown account'}</Typography>
                                    {log.userRole && <Typography variant="caption" color="text.secondary">{log.userRole}</Typography>}
                                  </Box>
                                </Box>
                              </TableCell>
                              <TableCell>{getActionLabel(log.actionType)} {humanize(log.module)}</TableCell>
                              <TableCell>{humanize(log.entityType)}</TableCell>
                              <TableCell>
                                <Chip
                                  label={`${outcome} (${log.responseStatus ?? 'N/A'})`}
                                  color={outcome === 'failed' ? 'error' : 'success'}
                                  size="small"
                                  variant="outlined"
                                />
                              </TableCell>
                              <TableCell align="right">
                                <Button size="small" startIcon={<Visibility />} onClick={() => setSelectedLog(log)}>
                                  View
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                        {!loading && filteredLogs.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={6} align="center">
                              {logs.length ? 'No audit records match the selected filters.' : 'No audit activity has been recorded yet.'}
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  <TablePagination
                    component="div"
                    count={total}
                    page={page}
                    onPageChange={(_, nextPage) => setPage(nextPage)}
                    rowsPerPage={PAGE_SIZE}
                    rowsPerPageOptions={[PAGE_SIZE]}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Dialog open={Boolean(selectedLog)} onClose={() => setSelectedLog(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Audit event details</DialogTitle>
        <DialogContent dividers>
          {selectedLog && (
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Actor</Typography><Typography>{selectedLog.actorName || selectedLog.username || 'Unknown account'}</Typography></Grid>
              <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Role</Typography><Typography>{selectedLog.userRole || 'Not recorded'}</Typography></Grid>
              <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Date and time</Typography><Typography>{formatTimestamp(selectedLog.createdAt)}</Typography></Grid>
              <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Action</Typography><Typography>{selectedLog.actionType || 'Not recorded'}</Typography></Grid>
              <Grid item xs={12}><Typography variant="caption" color="text.secondary">Endpoint</Typography><Typography sx={{ overflowWrap: 'anywhere' }}>{selectedLog.endpoint || 'Not recorded'}</Typography></Grid>
              <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Response status</Typography><Typography>{selectedLog.responseStatus ?? 'Not recorded'}</Typography></Grid>
              <Grid item xs={12} sm={6}><Typography variant="caption" color="text.secondary">Duration</Typography><Typography>{selectedLog.durationMs == null ? 'Not recorded' : `${selectedLog.durationMs} ms`}</Typography></Grid>
            </Grid>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setSelectedLog(null)}>Close</Button></DialogActions>
      </Dialog>
    </Box>
  );
};

export default Logs;
