import { useEffect, useMemo, useState } from 'react';
import html2canvas from 'html2canvas';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  FormControlLabel,
  IconButton,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { BugReport, Close } from '@mui/icons-material';
import api from '../services/api';
import {
  clearIssueDiagnostics,
  getRecentClientLogs,
  getRecentRequestIds,
  startIssueConsoleCapture,
} from '../services/issueDiagnostics';

const LOG_PREVIEW_LIMIT = 40;
const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') {
        reject(new Error('Could not encode the screenshot.'));
        return;
      }
      resolve(dataUrl.slice(dataUrl.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('Could not encode the screenshot.'));
    reader.readAsDataURL(blob);
  });
}

export default function IssueReportWidget() {
  const [open, setOpen] = useState(false);
  const [captureLoading, setCaptureLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState(null);
  const [clientLogs, setClientLogs] = useState([]);
  const [serverLogs, setServerLogs] = useState([]);
  const [requestIds, setRequestIds] = useState([]);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState(null);

  useEffect(() => startIssueConsoleCapture(), []);

  const logPreview = useMemo(
    () => [...clientLogs, ...serverLogs].slice(-LOG_PREVIEW_LIMIT).join('\n'),
    [clientLogs, serverLogs],
  );
  useEffect(() => {
    if (!screenshot) {
      setScreenshotUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(screenshot);
    setScreenshotUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [screenshot]);

  const openReport = async () => {
    setError('');
    setSuccess('');
    setDescription('');
    setConsent(false);
    setScreenshot(null);
    setClientLogs([]);
    setServerLogs([]);
    setRequestIds([]);
    setCaptureLoading(true);
    try {
      const canvas = await html2canvas(document.documentElement, {
        x: window.scrollX,
        y: window.scrollY,
        width: window.innerWidth,
        height: window.innerHeight,
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        scale: 0.65,
        useCORS: true,
        backgroundColor: '#ffffff',
        ignoreElements: (element) => Boolean(element.closest?.('[data-issue-report-widget="true"]')),
      });
      const image = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not create screenshot.')), 'image/png');
      });
      if (image.size > MAX_SCREENSHOT_BYTES) {
        throw new Error('The screen capture is over 5 MB. Close large images or zoom out, then try again.');
      }
      setScreenshot(image);
      setClientLogs(getRecentClientLogs());
      const ids = getRecentRequestIds();
      setRequestIds(ids);
      setOpen(true);
      try {
        const response = await api.post('/issue-reports/diagnostics', { requestIds: ids });
        setServerLogs(response.data?.events || []);
      } catch {
        setServerLogs([]);
        setError('Correlated server diagnostics could not be previewed. Request IDs will still be included.');
      }
    } catch (captureError) {
      setError(captureError.message || 'Could not capture this screen.');
      setOpen(true);
    } finally {
      setCaptureLoading(false);
    }
  };

  const submitReport = async () => {
    if (!description.trim() || !screenshot || !consent || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const response = await api.post('/issue-reports', {
        description: description.trim(),
        source: 'web',
        page: window.location.pathname,
        userAgent: navigator.userAgent,
        requestIds,
        clientLogs,
        screenshotBase64: await blobToBase64(screenshot),
      }, {
        timeout: 60000,
      });
      setSuccess(`Report sent. Ticket ${response.data?.ticketNumber || 'created'}.`);
      clearIssueDiagnostics();
      setDescription('');
      setScreenshot(null);
      setClientLogs([]);
      setServerLogs([]);
      setConsent(false);
    } catch (submitError) {
      setError(submitError.data?.detail || submitError.response?.data?.detail || submitError.message || 'Could not send issue report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Tooltip title="Log an issue">
        <Fab
          color="primary"
          aria-label="Log an issue"
          data-issue-report-widget="true"
          onClick={openReport}
          disabled={captureLoading}
          sx={{ position: 'fixed', right: 24, bottom: 24, zIndex: 1250 }}
        >
          {captureLoading ? <CircularProgress size={24} color="inherit" /> : <BugReport />}
        </Fab>
      </Tooltip>
      <Dialog
        open={open}
        onClose={() => !submitting && setOpen(false)}
        fullWidth
        maxWidth="md"
        data-issue-report-widget="true"
      >
        <DialogTitle sx={{ pr: 7 }}>
          Log an issue
          <IconButton
            aria-label="Close"
            disabled={submitting}
            onClick={() => setOpen(false)}
            sx={{ position: 'absolute', right: 12, top: 10 }}
          >
            <Close />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}
          {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            maxRows={8}
            label="What happened?"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            inputProps={{ maxLength: 4000 }}
            helperText={`${description.length}/4000 characters`}
            sx={{ mb: 2 }}
          />
          {screenshot && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>Current screen preview</Typography>
              <Box
                component="img"
                src={screenshotUrl}
                alt="Current application screen"
                sx={{ display: 'block', maxWidth: '100%', maxHeight: 320, border: '1px solid #ddd', borderRadius: 1 }}
              />
            </Box>
          )}
          <Typography variant="subtitle2">Redacted diagnostic preview</Typography>
          <Typography variant="caption" color="text.secondary">
            Access tokens, secret values, and email addresses are redacted. Review the screenshot and report details before sending.
          </Typography>
          <Box
            component="pre"
            sx={{ mt: 1, p: 1.5, maxHeight: 180, overflow: 'auto', bgcolor: '#f5f5f5', whiteSpace: 'pre-wrap', fontSize: 11 }}
          >
            {logPreview || 'No client logs or correlated server warnings/errors were captured.'}
          </Box>
          <FormControlLabel
            control={<Checkbox checked={consent} onChange={(event) => setConsent(event.target.checked)} />}
            label="I reviewed this report and consent to sending the screenshot and diagnostics to the IT team."
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setOpen(false)} disabled={submitting}>Cancel</Button>
          <Button
            variant="contained"
            onClick={submitReport}
            disabled={!description.trim() || !screenshot || !consent || submitting}
            startIcon={submitting ? <CircularProgress size={16} /> : <BugReport />}
          >
            {submitting ? 'Sending…' : 'Send to IT'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
