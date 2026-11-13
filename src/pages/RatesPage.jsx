import { useCallback, useEffect, useState } from 'react';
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
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Add, Edit, RemoveCircleOutline, Restore } from '@mui/icons-material';
import rateService from '../services/rateService';

const emptyRate = () => ({
  customerId: '',
  vehicleTypeId: '',
  destinationPattern: '',
  commodityId: '',
  scheduleId: '',
  fixedAmount: '',
  perKm: '',
  perTon: '',
  perDay: '',
  labourHourlyRate: '',
  craneHourlyRate: '',
  priority: 0,
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: '2099-12-31',
});

const optionsOrAny = (options = []) => [
  <MenuItem key="any" value="">Any</MenuItem>,
  ...options.map((option) => (
    <MenuItem key={option.id} value={String(option.id)}>{option.name}</MenuItem>
  )),
];

const amountLabel = (label, amount, unit = '') =>
  amount === null || amount === undefined ? null : `${label}: ${Number(amount).toFixed(2)}${unit}`;

const RatesPage = () => {
  const [rates, setRates] = useState([]);
  const [references, setReferences] = useState({ customers: [], vehicleTypes: [], commodities: [], schedules: [] });
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRate, setEditingRate] = useState(null);
  const [form, setForm] = useState(emptyRate);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rateData, referenceData] = await Promise.all([
        rateService.getRates(includeInactive),
        rateService.getReferences(),
      ]);
      setRates(Array.isArray(rateData) ? rateData : []);
      setReferences(referenceData || { customers: [], vehicleTypes: [], commodities: [], schedules: [] });
    } catch (loadError) {
      setError(loadError.message || 'Could not load rates.');
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingRate(null);
    setForm(emptyRate());
    setDialogOpen(true);
  };

  const openEdit = (rate) => {
    setEditingRate(rate);
    setForm({
      customerId: rate.customerId ? String(rate.customerId) : '',
      vehicleTypeId: rate.vehicleTypeId ? String(rate.vehicleTypeId) : '',
      destinationPattern: rate.destinationPattern || '',
      commodityId: rate.commodityId ? String(rate.commodityId) : '',
      scheduleId: rate.scheduleId ? String(rate.scheduleId) : '',
      fixedAmount: rate.fixedAmount ?? '',
      perKm: rate.perKm ?? '',
      perTon: rate.perTon ?? '',
      perDay: rate.perDay ?? '',
      labourHourlyRate: rate.labourHourlyRate ?? '',
      craneHourlyRate: rate.craneHourlyRate ?? '',
      priority: rate.priority ?? 0,
      validFrom: rate.validFrom || '',
      validTo: rate.validTo || '',
    });
    setDialogOpen(true);
  };

  const setField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const saveRate = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const optionalNumber = (value) => value === '' ? null : Number(value);
    const payload = {
      ...form,
      customerId: optionalNumber(form.customerId),
      vehicleTypeId: optionalNumber(form.vehicleTypeId),
      commodityId: optionalNumber(form.commodityId),
      scheduleId: optionalNumber(form.scheduleId),
      fixedAmount: optionalNumber(form.fixedAmount) ?? 0,
      perKm: optionalNumber(form.perKm),
      perTon: optionalNumber(form.perTon),
      perDay: optionalNumber(form.perDay),
      labourHourlyRate: optionalNumber(form.labourHourlyRate),
      craneHourlyRate: optionalNumber(form.craneHourlyRate),
      priority: Number(form.priority || 0),
    };
    try {
      if (editingRate) {
        await rateService.updateRate(editingRate.id, payload);
      } else {
        await rateService.createRate(payload);
      }
      setDialogOpen(false);
      await loadData();
    } catch (saveError) {
      setError(saveError.message || 'Could not save this rate.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (rate) => {
    const action = rate.isActive ? 'deactivate' : 'reactivate';
    if (!window.confirm(`Are you sure you want to ${action} this rate? Existing billing history will be preserved.`)) {
      return;
    }
    setError('');
    try {
      await rateService.setRateActive(rate.id, !rate.isActive);
      await loadData();
    } catch (toggleError) {
      setError(toggleError.message || `Could not ${action} this rate.`);
    }
  };

  const pricingSummary = (rate) => [
    amountLabel('Fixed', rate.fixedAmount),
    amountLabel('km', rate.perKm, '/km'),
    amountLabel('ton', rate.perTon, '/ton'),
    amountLabel('day', rate.perDay, '/day'),
    amountLabel('Labour', rate.labourHourlyRate, '/hr'),
    amountLabel('Crane', rate.craneHourlyRate, '/hr'),
  ].filter(Boolean).join(' · ');

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1500, mx: 'auto' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} mb={2}>
        <Box>
          <Typography variant="h4" fontWeight={700}>Rates</Typography>
          <Typography color="text.secondary">Manage customer, vehicle and service rates. Deactivated rates remain available for historical billing.</Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <FormControlLabel
            control={<Switch checked={includeInactive} onChange={(event) => setIncludeInactive(event.target.checked)} />}
            label="Show inactive"
          />
          <Button variant="contained" startIcon={<Add />} onClick={openCreate}>Add rate</Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Customer / destination</TableCell>
              <TableCell>Vehicle / commodity</TableCell>
              <TableCell>Pricing</TableCell>
              <TableCell>Schedule</TableCell>
              <TableCell>Valid dates</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={7} align="center"><CircularProgress size={26} /></TableCell></TableRow>
            ) : rates.length === 0 ? (
              <TableRow><TableCell colSpan={7} align="center">No rates found. Add your first rate to get started.</TableCell></TableRow>
            ) : rates.map((rate) => (
              <TableRow key={rate.id} hover>
                <TableCell>
                  <Typography fontWeight={600}>{rate.customerName || 'Any customer'}</Typography>
                  <Typography variant="caption" color="text.secondary">{rate.destinationPattern || 'Any destination'}</Typography>
                </TableCell>
                <TableCell>
                  <Typography>{rate.vehicleTypeName || 'Any vehicle'}</Typography>
                  <Typography variant="caption" color="text.secondary">{rate.commodityName || 'Any commodity'}</Typography>
                </TableCell>
                <TableCell>{pricingSummary(rate) || '—'}</TableCell>
                <TableCell>{rate.scheduleName || 'Any time'}</TableCell>
                <TableCell>{rate.validFrom} – {rate.validTo}</TableCell>
                <TableCell><Chip size="small" label={rate.isActive ? 'Active' : 'Inactive'} color={rate.isActive ? 'success' : 'default'} /></TableCell>
                <TableCell align="right">
                  <Button size="small" startIcon={<Edit />} onClick={() => openEdit(rate)}>Edit</Button>
                  <Button
                    size="small"
                    color={rate.isActive ? 'warning' : 'success'}
                    startIcon={rate.isActive ? <RemoveCircleOutline /> : <Restore />}
                    onClick={() => toggleActive(rate)}
                  >
                    {rate.isActive ? 'Deactivate' : 'Reactivate'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="md" fullWidth>
        <Box component="form" onSubmit={saveRate}>
          <DialogTitle>{editingRate ? 'Edit rate' : 'Add rate'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormControl fullWidth>
                  <InputLabel>Customer</InputLabel>
                  <Select label="Customer" value={form.customerId} onChange={setField('customerId')}>{optionsOrAny(references.customers)}</Select>
                </FormControl>
                <FormControl fullWidth>
                  <InputLabel>Vehicle type</InputLabel>
                  <Select label="Vehicle type" value={form.vehicleTypeId} onChange={setField('vehicleTypeId')}>{optionsOrAny(references.vehicleTypes)}</Select>
                </FormControl>
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormControl fullWidth>
                  <InputLabel>Commodity</InputLabel>
                  <Select label="Commodity" value={form.commodityId} onChange={setField('commodityId')}>{optionsOrAny(references.commodities)}</Select>
                </FormControl>
                <FormControl fullWidth>
                  <InputLabel>Rate schedule</InputLabel>
                  <Select label="Rate schedule" value={form.scheduleId} onChange={setField('scheduleId')}>{optionsOrAny(references.schedules)}</Select>
                </FormControl>
              </Stack>
              <TextField label="Destination contains" value={form.destinationPattern} onChange={setField('destinationPattern')} fullWidth />
              <Typography variant="subtitle2">Rate amounts (ZAR)</Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                {[
                  ['fixedAmount', 'Fixed amount'],
                  ['perKm', 'Per kilometre'],
                  ['perTon', 'Per ton'],
                ].map(([field, label]) => (
                  <TextField key={field} label={label} type="number" inputProps={{ min: 0, step: 0.01 }} value={form[field]} onChange={setField(field)} fullWidth />
                ))}
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                {[
                  ['perDay', 'Per day'],
                  ['labourHourlyRate', 'Labour per hour'],
                  ['craneHourlyRate', 'Crane per hour'],
                ].map(([field, label]) => (
                  <TextField key={field} label={label} type="number" inputProps={{ min: 0, step: 0.01 }} value={form[field]} onChange={setField(field)} fullWidth />
                ))}
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField label="Priority" type="number" value={form.priority} onChange={setField('priority')} fullWidth />
                <TextField label="Valid from" type="date" InputLabelProps={{ shrink: true }} value={form.validFrom} onChange={setField('validFrom')} fullWidth required />
                <TextField label="Valid to" type="date" InputLabelProps={{ shrink: true }} value={form.validTo} onChange={setField('validTo')} fullWidth required />
              </Stack>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving…' : editingRate ? 'Save changes' : 'Add rate'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
};

export default RatesPage;
