import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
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
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Add, AttachFile, DeleteOutline, Edit, OpenInNew, PlayArrow, Restore } from '@mui/icons-material';
import workOrderService from '../services/workOrderService';
import { customerService } from '../services/customerService';
import { driverService } from '../services/driverService';
import { vehicleService } from '../services/vehicleService';

const STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'APPROVED'];
const PROOF_TYPES = ['DOCUMENT', 'PHOTO', 'SIGNATURE', 'POD'];

const emptyWorkOrder = () => ({
  title: '',
  customerId: '',
  scopeOfWork: '',
  jobInstructions: '',
  deliverables: '',
  assignedDriverId: '',
  assignedVehicleId: '',
  teamName: '',
  dueDate: '',
  sowTemplateId: '',
});

const emptyTemplate = () => ({
  name: '',
  description: '',
  scopeOfWork: '',
  jobInstructions: '',
  deliverables: '',
});

const itemsFrom = (response) => {
  const data = response?.data ?? response;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.content)) return data.content;
  if (Array.isArray(data?.items)) return data.items;
  return [];
};

const customerLabel = (customer) =>
  customer.name || customer.customerName || customer.companyName || customer.customerCode || 'Customer details unavailable';

const driverLabel = (driver) =>
  [driver.firstName, driver.lastName].filter(Boolean).join(' ') || driver.name || 'Driver details unavailable';

const vehicleLabel = (vehicle) =>
  vehicle.registrationNumber || vehicle.registration || vehicle.fleetNumber || vehicle.name || 'Vehicle details unavailable';

const nextStatus = (status) => {
  const currentIndex = STATUSES.indexOf(status);
  return currentIndex >= 0 ? STATUSES[currentIndex + 1] || null : null;
};

const statusColor = (status) => {
  if (status === 'APPROVED') return 'success';
  if (status === 'COMPLETED') return 'info';
  if (status === 'IN_PROGRESS') return 'warning';
  return 'default';
};

const WorkOrdersPage = ({ templatesOnly = false }) => {
  const location = useLocation();
  const showTemplates = templatesOnly || location.pathname.endsWith('/templates');
  const [workOrders, setWorkOrders] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [orderDialogOpen, setOrderDialogOpen] = useState(false);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [orderForm, setOrderForm] = useState(emptyWorkOrder);
  const [templateForm, setTemplateForm] = useState(emptyTemplate);
  const [proofType, setProofType] = useState('DOCUMENT');
  const [uploadingProof, setUploadingProof] = useState(false);

  const customerNames = useMemo(() => new Map(customers.map((item) => [Number(item.id), customerLabel(item)])), [customers]);
  const driverNames = useMemo(() => new Map(drivers.map((item) => [Number(item.id), driverLabel(item)])), [drivers]);
  const vehicleNames = useMemo(() => new Map(vehicles.map((item) => [Number(item.id), vehicleLabel(item)])), [vehicles]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [customerResult, driverResult, vehicleResult, templateResult, orderResult] = await Promise.all([
        customerService.getActiveCustomers(),
        driverService.getAllDrivers({ size: 1000 }),
        vehicleService.getAllVehicles({ size: 1000 }),
        workOrderService.getTemplates(true),
        workOrderService.getWorkOrders(statusFilter || undefined),
      ]);
      setCustomers(itemsFrom(customerResult));
      setDrivers(itemsFrom(driverResult));
      setVehicles(itemsFrom(vehicleResult));
      setTemplates(itemsFrom(templateResult));
      setWorkOrders(itemsFrom(orderResult));
    } catch (loadError) {
      setError(loadError.message || 'Could not load work orders and reference data.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openNewOrder = () => {
    setEditingOrder(null);
    setOrderForm(emptyWorkOrder());
    setOrderDialogOpen(true);
  };

  const openOrder = (order) => {
    setEditingOrder(order);
    setOrderForm({
      title: order.title || '',
      customerId: order.customerId ? String(order.customerId) : '',
      scopeOfWork: order.scopeOfWork || '',
      jobInstructions: order.jobInstructions || '',
      deliverables: order.deliverables || '',
      assignedDriverId: order.assignedDriverId ? String(order.assignedDriverId) : '',
      assignedVehicleId: order.assignedVehicleId ? String(order.assignedVehicleId) : '',
      teamName: order.teamName || '',
      dueDate: order.dueDate || '',
      sowTemplateId: order.sowTemplateId ? String(order.sowTemplateId) : '',
    });
    setOrderDialogOpen(true);
  };

  const setOrderField = (field) => (event) => {
    const value = event.target.value;
    setOrderForm((current) => ({ ...current, [field]: value }));
    if (field === 'sowTemplateId' && value) {
      const template = templates.find((item) => String(item.id) === String(value));
      if (template) {
        setOrderForm((current) => ({
          ...current,
          sowTemplateId: value,
          scopeOfWork: template.scopeOfWork || '',
          jobInstructions: template.jobInstructions || '',
          deliverables: template.deliverables || '',
        }));
      }
    }
  };

  const saveOrder = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const numberOrNull = (value) => value === '' ? null : Number(value);
    const payload = {
      ...orderForm,
      customerId: numberOrNull(orderForm.customerId),
      assignedDriverId: numberOrNull(orderForm.assignedDriverId),
      assignedVehicleId: numberOrNull(orderForm.assignedVehicleId),
      sowTemplateId: numberOrNull(orderForm.sowTemplateId),
    };
    try {
      if (editingOrder) {
        await workOrderService.updateWorkOrder(editingOrder.id, payload);
      } else {
        await workOrderService.createWorkOrder(payload);
      }
      setOrderDialogOpen(false);
      await loadData();
    } catch (saveError) {
      setError(saveError.message || 'Could not save this work order.');
    } finally {
      setSaving(false);
    }
  };

  const advanceOrder = async (order) => {
    const next = nextStatus(order.status);
    if (!next) return;
    if ((next === 'COMPLETED' || next === 'APPROVED') && !order.proofs?.length) {
      setError('Upload proof of completion before moving this work order to Completed or Approved.');
      return;
    }
    setError('');
    try {
      await workOrderService.updateStatus(order.id, next);
      await loadData();
    } catch (statusError) {
      setError(statusError.message || 'Could not update work order status.');
    }
  };

  const deleteOrder = async (order) => {
    if (!window.confirm(`Delete pending work order ${order.workOrderNumber}?`)) return;
    setError('');
    try {
      await workOrderService.deleteWorkOrder(order.id);
      await loadData();
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete this work order.');
    }
  };

  const uploadProof = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !editingOrder) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Proof files must be 5 MB or smaller.');
      return;
    }
    setUploadingProof(true);
    setError('');
    try {
      const proof = await workOrderService.uploadProof(editingOrder.id, proofType, file);
      setEditingOrder((current) => ({ ...current, proofs: [...(current.proofs || []), proof] }));
      setWorkOrders((current) => current.map((order) => (
        order.id === editingOrder.id
          ? { ...order, proofs: [...(order.proofs || []), proof] }
          : order
      )));
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload proof. Check the storage configuration and try again.');
    } finally {
      setUploadingProof(false);
    }
  };

  const deleteProof = async (proof) => {
    if (!editingOrder || ['COMPLETED', 'APPROVED'].includes(editingOrder.status)) return;
    setError('');
    try {
      const updated = await workOrderService.deleteProof(editingOrder.id, proof.id);
      setEditingOrder(updated);
      setWorkOrders((current) => current.map((order) => order.id === updated.id ? updated : order));
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete this proof.');
    }
  };

  const isOrderEditable = !editingOrder || ['PENDING', 'IN_PROGRESS'].includes(editingOrder.status);

  const openNewTemplate = () => {
    setEditingTemplate(null);
    setTemplateForm(emptyTemplate());
    setTemplateDialogOpen(true);
  };

  const openTemplate = (template) => {
    setEditingTemplate(template);
    setTemplateForm({
      name: template.name || '',
      description: template.description || '',
      scopeOfWork: template.scopeOfWork || '',
      jobInstructions: template.jobInstructions || '',
      deliverables: template.deliverables || '',
    });
    setTemplateDialogOpen(true);
  };

  const setTemplateField = (field) => (event) =>
    setTemplateForm((current) => ({ ...current, [field]: event.target.value }));

  const saveTemplate = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingTemplate) {
        await workOrderService.updateTemplate(editingTemplate.id, templateForm);
      } else {
        await workOrderService.createTemplate(templateForm);
      }
      setTemplateDialogOpen(false);
      await loadData();
    } catch (saveError) {
      setError(saveError.message || 'Could not save this SOW template.');
    } finally {
      setSaving(false);
    }
  };

  const toggleTemplateActive = async (template) => {
    const action = template.isActive ? 'deactivate' : 'reactivate';
    if (!window.confirm(`${action[0].toUpperCase()}${action.slice(1)} the "${template.name}" template?`)) return;
    setError('');
    try {
      await workOrderService.setTemplateActive(template.id, !template.isActive);
      await loadData();
    } catch (toggleError) {
      setError(toggleError.message || `Could not ${action} this template.`);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1500, mx: 'auto' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} mb={2}>
        <Box>
          <Typography variant="h4" fontWeight={700}>{showTemplates ? 'SOW Templates' : 'Work Orders'}</Typography>
          <Typography color="text.secondary">
            {showTemplates
              ? 'Configure reusable scopes of work, instructions and deliverables.'
              : 'Assign work, track progress and keep completion evidence with each order.'}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          {showTemplates && (
            <Button component={Link} to="/work-orders" variant="outlined">Work orders</Button>
          )}
          {!showTemplates && (
            <>
              <Button component={Link} to="/work-orders/templates" variant="outlined">SOW templates</Button>
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Status</InputLabel>
                <Select label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <MenuItem value="">All statuses</MenuItem>
                  {STATUSES.map((status) => <MenuItem key={status} value={status}>{status.replace('_', ' ')}</MenuItem>)}
                </Select>
              </FormControl>
            </>
          )}
          <Button variant="contained" startIcon={<Add />} onClick={showTemplates ? openNewTemplate : openNewOrder}>
            {showTemplates ? 'Add template' : 'Create order'}
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          {showTemplates ? (
            <>
              <TableHead><TableRow><TableCell>Name</TableCell><TableCell>Description</TableCell><TableCell>Scope / deliverables</TableCell><TableCell>Status</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={5} align="center"><CircularProgress size={26} /></TableCell></TableRow>
                ) : templates.length === 0 ? (
                  <TableRow><TableCell colSpan={5} align="center">No templates yet. Add an SOW template to reuse its details in work orders.</TableCell></TableRow>
                ) : templates.map((template) => (
                  <TableRow key={template.id} hover>
                    <TableCell><Typography fontWeight={600}>{template.name}</Typography></TableCell>
                    <TableCell>{template.description || '—'}</TableCell>
                    <TableCell>
                      <Typography variant="body2">{template.scopeOfWork}</Typography>
                      <Typography variant="caption" color="text.secondary">{template.deliverables || 'No deliverables specified'}</Typography>
                    </TableCell>
                    <TableCell><Chip size="small" label={template.isActive ? 'Active' : 'Inactive'} color={template.isActive ? 'success' : 'default'} /></TableCell>
                    <TableCell align="right">
                      <Button size="small" startIcon={<Edit />} onClick={() => openTemplate(template)}>Edit</Button>
                      <Button size="small" startIcon={template.isActive ? <DeleteOutline /> : <Restore />} onClick={() => toggleTemplateActive(template)}>
                        {template.isActive ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </>
          ) : (
            <>
              <TableHead><TableRow><TableCell>Work order</TableCell><TableCell>Customer / assignment</TableCell><TableCell>Scope</TableCell><TableCell>Due date</TableCell><TableCell>Status</TableCell><TableCell>Proof</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={7} align="center"><CircularProgress size={26} /></TableCell></TableRow>
                ) : workOrders.length === 0 ? (
                  <TableRow><TableCell colSpan={7} align="center">No work orders found. Create an order to get started.</TableCell></TableRow>
                ) : workOrders.map((order) => {
                  const next = nextStatus(order.status);
                  const needsProof = next === 'COMPLETED' || next === 'APPROVED';
                  const canAdvance = Boolean(next) && (!needsProof || order.proofs?.length > 0);
                  return (
                    <TableRow key={order.id} hover>
                      <TableCell>
                        <Typography fontWeight={600}>{order.workOrderNumber}</Typography>
                        <Typography variant="body2">{order.title}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography>{customerNames.get(Number(order.customerId)) || (order.customerId ? `Customer ${order.customerId}` : '—')}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {[order.assignedDriverId && driverNames.get(Number(order.assignedDriverId)), order.assignedVehicleId && vehicleNames.get(Number(order.assignedVehicleId))].filter(Boolean).join(' · ') || order.teamName || 'Unassigned'}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 280 }}><Typography noWrap title={order.scopeOfWork}>{order.scopeOfWork}</Typography></TableCell>
                      <TableCell>{order.dueDate || '—'}</TableCell>
                      <TableCell><Chip size="small" label={order.status?.replace('_', ' ')} color={statusColor(order.status)} /></TableCell>
                      <TableCell>{order.proofs?.length || 0}</TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <Button size="small" startIcon={<Edit />} onClick={() => openOrder(order)}>Open</Button>
                          {next && (
                            <Tooltip title={!canAdvance ? 'Upload proof before completing or approving this order.' : `Move to ${next.replace('_', ' ')}`}>
                              <span>
                                <Button size="small" startIcon={<PlayArrow />} disabled={!canAdvance} onClick={() => advanceOrder(order)}>
                                  Next
                                </Button>
                              </span>
                            </Tooltip>
                          )}
                          {order.status === 'PENDING' && !order.proofs?.length && (
                            <Tooltip title="Delete pending work order">
                              <IconButton size="small" color="error" onClick={() => deleteOrder(order)}><DeleteOutline fontSize="small" /></IconButton>
                            </Tooltip>
                          )}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </>
          )}
        </Table>
      </TableContainer>

      <Dialog open={orderDialogOpen} onClose={() => !saving && !uploadingProof && setOrderDialogOpen(false)} maxWidth="md" fullWidth>
        <Box component="form" onSubmit={saveOrder}>
          <DialogTitle>{editingOrder ? `${editingOrder.workOrderNumber} — Work order` : 'Create work order'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
              <TextField label="Title" value={orderForm.title} onChange={setOrderField('title')} required disabled={!isOrderEditable} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormControl fullWidth>
                  <InputLabel>Customer</InputLabel>
                  <Select label="Customer" value={orderForm.customerId} onChange={setOrderField('customerId')} disabled={!isOrderEditable}>
                    <MenuItem value="">No customer</MenuItem>
                    {customers.map((item) => <MenuItem key={item.id} value={String(item.id)}>{customerLabel(item)}</MenuItem>)}
                  </Select>
                </FormControl>
                <FormControl fullWidth>
                  <InputLabel>SOW template</InputLabel>
                  <Select label="SOW template" value={orderForm.sowTemplateId} onChange={setOrderField('sowTemplateId')} disabled={!isOrderEditable}>
                    <MenuItem value="">No template</MenuItem>
                    {templates.filter((item) => item.isActive).map((item) => <MenuItem key={item.id} value={String(item.id)}>{item.name}</MenuItem>)}
                  </Select>
                </FormControl>
              </Stack>
              <TextField label="Scope of work" value={orderForm.scopeOfWork} onChange={setOrderField('scopeOfWork')} multiline minRows={3} required disabled={!isOrderEditable} />
              <TextField label="Job instructions" value={orderForm.jobInstructions} onChange={setOrderField('jobInstructions')} multiline minRows={2} disabled={!isOrderEditable} />
              <TextField label="Deliverables" value={orderForm.deliverables} onChange={setOrderField('deliverables')} multiline minRows={2} disabled={!isOrderEditable} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormControl fullWidth>
                  <InputLabel>Assigned driver</InputLabel>
                  <Select label="Assigned driver" value={orderForm.assignedDriverId} onChange={setOrderField('assignedDriverId')} disabled={!isOrderEditable}>
                    <MenuItem value="">Unassigned</MenuItem>
                    {drivers.map((item) => <MenuItem key={item.id} value={String(item.id)}>{driverLabel(item)}</MenuItem>)}
                  </Select>
                </FormControl>
                <FormControl fullWidth>
                  <InputLabel>Assigned vehicle</InputLabel>
                  <Select label="Assigned vehicle" value={orderForm.assignedVehicleId} onChange={setOrderField('assignedVehicleId')} disabled={!isOrderEditable}>
                    <MenuItem value="">Unassigned</MenuItem>
                    {vehicles.map((item) => <MenuItem key={item.id} value={String(item.id)}>{vehicleLabel(item)}</MenuItem>)}
                  </Select>
                </FormControl>
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField label="Team name" value={orderForm.teamName} onChange={setOrderField('teamName')} fullWidth disabled={!isOrderEditable} />
                <TextField label="Due date" type="date" InputLabelProps={{ shrink: true }} value={orderForm.dueDate} onChange={setOrderField('dueDate')} fullWidth disabled={!isOrderEditable} />
              </Stack>
              {editingOrder && (
                <Box>
                  <Typography variant="subtitle1" fontWeight={600} mb={1}>Completion proof</Typography>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} mb={1}>
                    <FormControl size="small" sx={{ minWidth: 150 }}>
                      <InputLabel>Proof type</InputLabel>
                      <Select label="Proof type" value={proofType} onChange={(event) => setProofType(event.target.value)} disabled={!isOrderEditable}>
                        {PROOF_TYPES.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
                      </Select>
                    </FormControl>
                    <Button component="label" variant="outlined" startIcon={uploadingProof ? <CircularProgress size={16} /> : <AttachFile />} disabled={uploadingProof || !isOrderEditable}>
                      Upload proof
                      <input hidden type="file" onChange={uploadProof} />
                    </Button>
                    {editingOrder.proofs?.length ? <Typography variant="body2">{editingOrder.proofs.length} file(s) attached</Typography> : <Typography variant="body2" color="text.secondary">Proof is required to complete or approve this order.</Typography>}
                  </Stack>
                  <Stack spacing={0.5}>
                    {(editingOrder.proofs || []).map((proof) => (
                      <Stack key={proof.id} direction="row" alignItems="center" spacing={1}>
                        <AttachFile fontSize="small" />
                        <Typography variant="body2" flex={1}>{proof.fileName} · {proof.proofType}</Typography>
                        <Tooltip title="Open proof file"><IconButton size="small" component="a" href={proof.fileUrl} target="_blank" rel="noreferrer"><OpenInNew fontSize="small" /></IconButton></Tooltip>
                        {isOrderEditable && <Tooltip title="Remove proof"><IconButton size="small" color="error" onClick={() => deleteProof(proof)}><DeleteOutline fontSize="small" /></IconButton></Tooltip>}
                      </Stack>
                    ))}
                  </Stack>
                </Box>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setOrderDialogOpen(false)} disabled={saving || uploadingProof}>Close</Button>
            {(!editingOrder || editingOrder.status === 'PENDING' || editingOrder.status === 'IN_PROGRESS') && (
              <Button type="submit" variant="contained" disabled={saving || uploadingProof}>
                {saving ? 'Saving…' : editingOrder ? 'Save changes' : 'Create order'}
              </Button>
            )}
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={templateDialogOpen} onClose={() => !saving && setTemplateDialogOpen(false)} maxWidth="md" fullWidth>
        <Box component="form" onSubmit={saveTemplate}>
          <DialogTitle>{editingTemplate ? 'Edit SOW template' : 'Add SOW template'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
              <TextField label="Template name" value={templateForm.name} onChange={setTemplateField('name')} required />
              <TextField label="Description" value={templateForm.description} onChange={setTemplateField('description')} />
              <TextField label="Scope of work" value={templateForm.scopeOfWork} onChange={setTemplateField('scopeOfWork')} multiline minRows={3} required />
              <TextField label="Job instructions" value={templateForm.jobInstructions} onChange={setTemplateField('jobInstructions')} multiline minRows={2} />
              <TextField label="Deliverables" value={templateForm.deliverables} onChange={setTemplateField('deliverables')} multiline minRows={2} />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setTemplateDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : 'Save template'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
};

export default WorkOrdersPage;
