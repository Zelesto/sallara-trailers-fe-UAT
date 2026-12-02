import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import leaveService from '../services/leaveService';
import moneyRequestService from '../services/moneyRequestService';

const formatDate = (value) => value ? new Date(value).toLocaleDateString() : '—';

const ApprovalInbox = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasRole } = useAuth();
  const canApproveLeave = hasRole('SUPER_ADMIN') || hasRole('MANAGER');
  const canApproveMoney = hasRole('SUPER_ADMIN') || hasRole('FINANCE');
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab === 'money' && canApproveMoney
    ? 'money'
    : canApproveLeave ? 'leave' : 'money';
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [moneyRequests, setMoneyRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [leave, money] = await Promise.all([
        canApproveLeave ? leaveService.getPendingApprovals() : Promise.resolve([]),
        canApproveMoney ? moneyRequestService.getPendingApprovals() : Promise.resolve([]),
      ]);
      setLeaveRequests(leave);
      setMoneyRequests(money);
    } catch (requestError) {
      setError(requestError?.response?.data || requestError.message || 'Unable to load approvals.');
    } finally {
      setLoading(false);
    }
  }, [canApproveLeave, canApproveMoney]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleDecision = async (target, approved, notes = '') => {
    setSubmitting(true);
    setError('');
    try {
      if (target.kind === 'leave') {
        if (approved) {
          await leaveService.approveLeave(target.id);
        } else {
          await leaveService.rejectLeave(target.id, notes);
        }
      } else if (approved) {
        await moneyRequestService.approve(target.id, notes);
      } else {
        await moneyRequestService.reject(target.id, notes);
      }
      setRejectTarget(null);
      setRejectionReason('');
      await refresh();
    } catch (requestError) {
      setError(requestError?.response?.data || requestError.message || 'Unable to update this request.');
    } finally {
      setSubmitting(false);
    }
  };

  const openRejectDialog = (kind, id) => {
    setRejectTarget({ kind, id });
    setRejectionReason('');
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Typography variant="h4" sx={{ mb: 0.5 }}>Approvals</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Review driver leave and money requests assigned to your role.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Paper sx={{ p: 2 }}>
        {(canApproveLeave || canApproveMoney) && (
          <Tabs
            value={activeTab}
            onChange={(_, value) => setSearchParams({ tab: value })}
            sx={{ mb: 2 }}
          >
            {canApproveLeave && <Tab value="leave" label={`Leave (${leaveRequests.length})`} />}
            {canApproveMoney && <Tab value="money" label={`Money requests (${moneyRequests.length})`} />}
          </Tabs>
        )}
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress />
          </Box>
        ) : activeTab === 'leave' ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Driver</TableCell>
                  <TableCell>Leave type</TableCell>
                  <TableCell>Dates</TableCell>
                  <TableCell>Days</TableCell>
                  <TableCell>Reason</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {leaveRequests.map((request) => (
                  <TableRow key={request.id} hover>
                    <TableCell>{request.driverName}</TableCell>
                    <TableCell>{request.leaveType}</TableCell>
                    <TableCell>{formatDate(request.startDate)} – {formatDate(request.endDate)}</TableCell>
                    <TableCell>{request.durationDays}</TableCell>
                    <TableCell>{request.reason || '—'}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Button size="small" onClick={() => handleDecision({ kind: 'leave', id: request.id }, true)}>Approve</Button>
                      <Button size="small" color="error" onClick={() => openRejectDialog('leave', request.id)}>Reject</Button>
                    </TableCell>
                  </TableRow>
                ))}
                {leaveRequests.length === 0 && (
                  <TableRow><TableCell colSpan={6} align="center">No pending leave requests.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Driver</TableCell>
                  <TableCell>Request</TableCell>
                  <TableCell>Amount</TableCell>
                  <TableCell>Trip</TableCell>
                  <TableCell>Reason</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {moneyRequests.map((request) => (
                  <TableRow key={request.id} hover>
                    <TableCell>{request.driverName}</TableCell>
                    <TableCell><Chip size="small" label={request.requestType} /></TableCell>
                    <TableCell>{request.currency} {Number(request.amount).toFixed(2)}</TableCell>
                    <TableCell>{request.tripId || '—'}</TableCell>
                    <TableCell>{request.reason || '—'}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Button size="small" onClick={() => handleDecision({ kind: 'money', id: request.id }, true)}>Approve</Button>
                      <Button size="small" color="error" onClick={() => openRejectDialog('money', request.id)}>Reject</Button>
                    </TableCell>
                  </TableRow>
                ))}
                {moneyRequests.length === 0 && (
                  <TableRow><TableCell colSpan={6} align="center">No pending money requests.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
      <Dialog open={Boolean(rejectTarget)} onClose={() => !submitting && setRejectTarget(null)} fullWidth maxWidth="sm">
        <DialogTitle>Reject request</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            label="Reason"
            value={rejectionReason}
            onChange={(event) => setRejectionReason(event.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejectTarget(null)} disabled={submitting}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            disabled={submitting || !rejectionReason.trim()}
            onClick={() => handleDecision(rejectTarget, false, rejectionReason.trim())}
          >
            Reject
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ApprovalInbox;
