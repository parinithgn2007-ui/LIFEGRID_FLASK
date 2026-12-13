import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Package,
  Plus,
  Send,
  Truck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DISTRICT_NAMES } from '../data/districts';
import { MediaUploadControl } from '../components/MediaUploadControl';
import { AlertBanner, formatTimeAgo } from '../components/SharedUi';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { lifegridFlaskApi } from '../services/lifegridApi';
import {
  IncidentSeverity,
  ResourceAllocationItem,
  ResourceCategory,
  SupplyStockTransactionItem,
} from '../types/lifegrid';

const RESOURCE_CATEGORIES: { value: ResourceCategory; label: string }[] = [
  { value: 'food', label: 'Food Packets & Cooked Meals' },
  { value: 'water', label: 'Drinking Water' },
  { value: 'medicine', label: 'Medicines & First Aid' },
  { value: 'medical_aid', label: 'Medical Assistance' },
  { value: 'clothing_shelter', label: 'Clothing, Blankets & Shelter' },
  { value: 'rescue_transport', label: 'Rescue & Transportation' },
  { value: 'other', label: 'Other Supplies' },
];

const CATEGORY_LABEL_MAP: Record<string, string> = Object.fromEntries(
  RESOURCE_CATEGORIES.map((c) => [c.value, c.label])
);

function getExpiryBadge(expiryDate?: string | null): { text: string; tone: string } | null {
  if (!expiryDate) return null;
  const dt = new Date(expiryDate);
  if (Number.isNaN(dt.getTime())) return null;
  const daysLeft = Math.ceil((dt.getTime() - Date.now()) / 86400000);
  if (daysLeft < 0) return { text: `Expired (${expiryDate})`, tone: 'text-red-700 bg-red-50 border-red-200' };
  if (daysLeft <= 14) {
    return {
      text: `Expiring in ${daysLeft}d (${expiryDate})`,
      tone: 'text-amber-800 bg-amber-50 border-amber-200',
    };
  }
  return { text: `Exp: ${expiryDate}`, tone: 'text-slate-600 bg-slate-100 border-slate-200' };
}

export const CoordinationPage: React.FC = () => {
  const {
    user,
    apiConfig,
    volunteers,
    incidents,
    supplyHubs,
    resourceRequests,
    assignVolunteerToIncident,
    allocateHubSupply,
    createResourceRequest,
    reviewResourceRequest,
    refreshWorkspaceData,
  } = useApp();

  const [activeTab, setActiveTab] = useState<
    'volunteers' | 'supplies' | 'requests' | 'distributions'
  >('volunteers');
  const [selectedIncidentByVol, setSelectedIncidentByVol] = useState<
    Record<string, string>
  >({});
  const [allocHubId, setAllocHubId] = useState(supplyHubs[0]?.id || '');
  const [allocSku, setAllocSku] = useState(supplyHubs[0]?.items[0]?.sku || '');
  const [allocQty, setAllocQty] = useState('50');
  const [allocDistrict, setAllocDistrict] = useState(user?.district || 'Bengaluru Urban');
  const [allocDeliveryLoc, setAllocDeliveryLoc] = useState('');
  const [allocVolunteerId, setAllocVolunteerId] = useState('');

  // Admin Create Depot & Restock states
  const [showDepotForm, setShowDepotForm] = useState(false);
  const [depotName, setDepotName] = useState('');
  const [depotDistrict, setDepotDistrict] = useState(user?.district || '');
  const [depotAddress, setDepotAddress] = useState('');
  const [depotCoordName, setDepotCoordName] = useState(user?.fullName || '');
  const [depotPhone, setDepotPhone] = useState(user?.phone || '+91 ');
  const [depotLat, setDepotLat] = useState('12.9716');
  const [depotLng, setDepotLng] = useState('77.5946');

  const [showRestockForm, setShowRestockForm] = useState(false);
  const [restockSku, setRestockSku] = useState('FOOD-PKT');
  const [restockName, setRestockName] = useState('Cooked Meal / Food Packets');
  const [restockCategory, setRestockCategory] = useState<ResourceCategory>('food');
  const [restockUnit, setRestockUnit] = useState('packets');
  const [restockAddQty, setRestockAddQty] = useState('100');
  const [restockMinThreshold, setRestockMinThreshold] = useState('40');
  const [restockExpiry, setRestockExpiry] = useState('');

  // Requests state
  const [reqCategory, setReqCategory] = useState<ResourceCategory>('food');
  const [reqSku, setReqSku] = useState('FOOD-PKT');
  const [reqItemName, setReqItemName] = useState('Food Packets & Cooked Meals');
  const [reqQty, setReqQty] = useState('50');
  const [reqDistrict, setReqDistrict] = useState(user?.district || 'Bengaluru Urban');
  const [reqDeliveryAddress, setReqDeliveryAddress] = useState('');
  const [reqUrgency, setReqUrgency] = useState<IncidentSeverity>('high');
  const [reqNotes, setReqNotes] = useState('');

  // Distributions & stock transactions state
  const [allocations, setAllocations] = useState<ResourceAllocationItem[]>([]);
  const [stockTxs, setStockTxs] = useState<SupplyStockTransactionItem[]>([]);
  const [distAssetById, setDistAssetById] = useState<Record<string, string>>({});
  const [distQtyById, setDistQtyById] = useState<Record<string, string>>({});

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorFeedback, setErrorFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (supplyHubs.length > 0 && !supplyHubs.some((h) => h.id === allocHubId)) {
      setAllocHubId(supplyHubs[0].id);
      if (supplyHubs[0].items[0]) {
        setAllocSku(supplyHubs[0].items[0].sku);
      }
    }
  }, [supplyHubs, allocHubId]);

  const openIncidents = incidents.filter((i) => i.status !== 'resolved');
  const selectedHub = supplyHubs.find((h) => h.id === allocHubId) || supplyHubs[0];
  const isAdmin = user?.role === 'admin' || apiConfig.mode === 'demo';
  const isVolunteer = user?.role === 'volunteer';

  const loadDistributionLogs = useCallback(async () => {
    if (apiConfig.mode !== 'live_flask') return;
    try {
      const allocs = await lifegridFlaskApi.resources.listAllocations(apiConfig);
      setAllocations(allocs);
      if (user?.role === 'admin') {
        const txs = await lifegridFlaskApi.resources.listTransactions(apiConfig);
        setStockTxs(txs);
      }
    } catch {
      // Keep non-fatal if initial log load encounters transient error
    }
  }, [apiConfig, user?.role]);

  useEffect(() => {
    void loadDistributionLogs();
  }, [loadDistributionLogs]);

  const handleAssign = async (volunteerId: string) => {
    const incId = selectedIncidentByVol[volunteerId] || openIncidents[0]?.id;
    if (!incId) return;
    const vol = volunteers.find((v) => v.id === volunteerId);
    const inc = incidents.find((i) => i.id === incId);
    if (
      !window.confirm(
        `Dispatch ${vol?.fullName || 'selected responder'} to ${inc?.referenceCode || 'incident'}?`
      )
    ) {
      return;
    }
    setErrorFeedback(null);
    setFeedback(null);
    setBusy(true);
    try {
      await assignVolunteerToIncident(volunteerId, incId);
      setFeedback(
        `Assigned ${vol?.fullName || 'Unit'} (${vol?.callSign}) to ${inc?.referenceCode}.`
      );
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : 'Failed to assign volunteer unit.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHub) return;
    setErrorFeedback(null);
    setFeedback(null);
    const qty = Math.max(1, Number(allocQty) || 1);
    const skuToUse = allocSku || selectedHub.items[0]?.sku;
    if (!skuToUse) return;
    if (
      !window.confirm(
        `Authorize dispatch of ${qty} units (${skuToUse}) from ${selectedHub.name} to ${allocDistrict}?`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await allocateHubSupply(selectedHub.id, skuToUse, qty, allocDistrict, {
        deliveryLocation: allocDeliveryLoc.trim() || undefined,
        assignedVolunteerId: allocVolunteerId || undefined,
      });
      setAllocDeliveryLoc('');
      setFeedback(
        `Allocated ${qty} units (${skuToUse}) from ${selectedHub.name} to ${allocDistrict}.`
      );
      await loadDistributionLogs();
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : 'Failed to allocate depot stock.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDepot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depotName.trim() || !depotDistrict.trim() || !depotAddress.trim()) {
      setErrorFeedback('Provide depot name, district, and street address.');
      return;
    }
    setBusy(true);
    setErrorFeedback(null);
    try {
      await lifegridFlaskApi.resources.createHub(apiConfig, {
        name: depotName.trim(),
        district: depotDistrict.trim(),
        address: depotAddress.trim(),
        latitude: Number(depotLat) || 20.5937,
        longitude: Number(depotLng) || 78.9629,
        coordinatorName: depotCoordName.trim() || user?.fullName || 'Depot Coordinator',
        contactPhone: depotPhone.trim() || user?.phone || '+91 98450 00000',
      });
      setDepotName('');
      setDepotAddress('');
      setShowDepotForm(false);
      await refreshWorkspaceData();
      setFeedback('New relief supply depot created.');
    } catch (err) {
      setErrorFeedback(err instanceof Error ? err.message : 'Failed to create supply depot.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestockInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHub) return;
    const qty = Math.max(1, Number(restockAddQty) || 0);
    setBusy(true);
    setErrorFeedback(null);
    try {
      await lifegridFlaskApi.resources.updateInventory(apiConfig, selectedHub.id, {
        sku: restockSku.trim().toUpperCase(),
        name: restockName.trim(),
        category: restockCategory,
        unit: restockUnit.trim() || 'units',
        addQuantity: qty,
        minimumThreshold: Math.max(0, Number(restockMinThreshold) || 0),
        expiryDate: restockExpiry.trim() || null,
        notes: 'Incoming depot stock logged via Coordination Console.',
      });
      await refreshWorkspaceData();
      await loadDistributionLogs();
      setShowRestockForm(false);
      setFeedback(`Added ${qty} units (${restockSku.toUpperCase()}) to ${selectedHub.name}.`);
    } catch (err) {
      setErrorFeedback(err instanceof Error ? err.message : 'Failed to update depot inventory.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateDistribution = async (
    allocationId: string,
    status: 'in_transit' | 'delivered'
  ) => {
    setBusy(true);
    setErrorFeedback(null);
    try {
      const distQtyRaw = distQtyById[allocationId];
      await lifegridFlaskApi.resources.updateAllocation(apiConfig, allocationId, {
        status,
        distributedQuantity: distQtyRaw ? Number(distQtyRaw) : undefined,
        completionAssetId: distAssetById[allocationId],
      });
      await loadDistributionLogs();
      setFeedback(`Distribution status updated to ${status.replace('_', ' ')}.`);
    } catch (err) {
      setErrorFeedback(err instanceof Error ? err.message : 'Failed to update distribution.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorFeedback(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createResourceRequest({
        sku: reqSku.trim() || 'FOOD-PKT',
        itemName: reqItemName.trim() || 'Food & Relief Supplies',
        category: reqCategory,
        quantityRequested: Math.max(1, Number(reqQty) || 1),
        targetDistrict: reqDistrict.trim() || 'Bengaluru Urban',
        deliveryAddress: reqDeliveryAddress.trim() || undefined,
        urgency: reqUrgency,
        notes: reqNotes.trim() || undefined,
      });
      setReqNotes('');
      setReqDeliveryAddress('');
      setFeedback(`Submitted ${CATEGORY_LABEL_MAP[reqCategory] || ''} request for ${reqDistrict}.`);
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : 'Failed to submit resource request.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReviewRequest = async (
    requestId: string,
    status: 'approved' | 'fulfilled' | 'rejected'
  ) => {
    if (
      status !== 'approved' &&
      !window.confirm(`Confirm marking this resource request as ${status}?`)
    ) {
      return;
    }
    setErrorFeedback(null);
    setFeedback(null);
    setBusy(true);
    try {
      await reviewResourceRequest(requestId, {
        status,
        hubId: status === 'fulfilled' ? selectedHub?.id : undefined,
      });
      setFeedback(`Resource request marked ${status}.`);
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : 'Failed to update resource request.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy-950">
              Volunteer & Resource Coordination
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Manage credentialed field responders and regional relief depot inventory.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('volunteers')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'volunteers'
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Volunteer Roster ({volunteers.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('supplies')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'supplies'
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Package className="w-3.5 h-3.5" aria-hidden="true" />
              Supply Depots ({supplyHubs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'requests'
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
              Resource Requests ({resourceRequests.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('distributions')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'distributions'
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Truck className="w-3.5 h-3.5" aria-hidden="true" />
              Distributions ({allocations.length})
            </button>
          </div>
        </div>

        {errorFeedback && (
          <AlertBanner
            tone="error"
            message={errorFeedback}
            onDismiss={() => setErrorFeedback(null)}
          />
        )}

        {feedback && (
          <AlertBanner
            tone="success"
            message={feedback}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {activeTab === 'volunteers' ? (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Responder & Call Sign</th>
                    <th className="py-3 px-4">District</th>
                    <th className="py-3 px-4">Verified Skills</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Assign to Open Incident</th>
                    <th className="py-3 px-4 text-right">Dispatch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {volunteers.map((vol) => (
                    <tr key={vol.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-navy-950 text-sm">
                          {vol.fullName}
                        </p>
                        <p className="font-mono text-xs text-teal-700 mt-0.5">
                          {vol.callSign} · {vol.verifiedCredential}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                        {vol.district}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-xs">
                        {vol.skills.join(' · ')}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            vol.availability === 'available'
                              ? 'text-emerald-700'
                              : vol.availability === 'on_mission'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {vol.availability === 'available'
                            ? 'Available'
                            : vol.availability === 'on_mission'
                            ? 'On Mission'
                            : 'Off Duty'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          aria-label={`Select incident for ${vol.fullName}`}
                          value={
                            selectedIncidentByVol[vol.id] || openIncidents[0]?.id || ''
                          }
                          onChange={(e) =>
                            setSelectedIncidentByVol((prev) => ({
                              ...prev,
                              [vol.id]: e.target.value,
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white max-w-[220px]"
                        >
                          {openIncidents.map((inc) => (
                            <option key={inc.id} value={inc.id}>
                              {inc.referenceCode} ({inc.district})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => void handleAssign(vol.id)}
                            disabled={busy || openIncidents.length === 0}
                            className="px-3 py-1.5 text-xs font-semibold bg-navy-900 text-white rounded-md hover:bg-navy-800 disabled:opacity-50 whitespace-nowrap"
                          >
                            Assign Unit
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-slate-500">
                            Admin dispatch
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {volunteers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                        No registered volunteer units found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : activeTab === 'supplies' ? (
          <div className="space-y-6">
            {isAdmin && apiConfig.mode === 'live_flask' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowDepotForm((v) => !v);
                    setShowRestockForm(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Create Supply Depot
                </button>
                {selectedHub && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowRestockForm((v) => !v);
                      setShowDepotForm(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                  >
                    <Package className="w-3.5 h-3.5" aria-hidden="true" />
                    Record Incoming Stock / Item
                  </button>
                )}
              </div>
            )}

            {showDepotForm && (
              <form
                onSubmit={handleCreateDepot}
                className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
              >
                <input
                  type="text"
                  value={depotName}
                  onChange={(e) => setDepotName(e.target.value)}
                  placeholder="Depot Name (e.g. Kochi Community Kitchen Depot)"
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  list="coord-india-districts"
                  value={depotDistrict}
                  onChange={(e) => setDepotDistrict(e.target.value)}
                  placeholder="Any Indian District"
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={depotAddress}
                  onChange={(e) => setDepotAddress(e.target.value)}
                  placeholder="Depot Street Address"
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={depotCoordName}
                  onChange={(e) => setDepotCoordName(e.target.value)}
                  placeholder="Coordinator Name"
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  step="any"
                  value={depotLat}
                  onChange={(e) => setDepotLat(e.target.value)}
                  placeholder="Latitude"
                  className="px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="any"
                    value={depotLng}
                    onChange={(e) => setDepotLng(e.target.value)}
                    placeholder="Longitude"
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 font-semibold bg-navy-900 text-white rounded-lg"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {showRestockForm && selectedHub && (
              <form
                onSubmit={handleRestockInventory}
                className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
              >
                <div className="sm:col-span-4 font-semibold text-navy-950">
                  Add / Restock Inventory at {selectedHub.name}
                </div>
                <select
                  value={restockCategory}
                  onChange={(e) => setRestockCategory(e.target.value as ResourceCategory)}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {RESOURCE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={restockSku}
                  onChange={(e) => setRestockSku(e.target.value)}
                  placeholder="SKU (e.g. FOOD-PKT)"
                  className="px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
                <input
                  type="text"
                  value={restockName}
                  onChange={(e) => setRestockName(e.target.value)}
                  placeholder="Item Name"
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={restockUnit}
                  onChange={(e) => setRestockUnit(e.target.value)}
                  placeholder="Unit (packets / liters / kits)"
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  min={1}
                  value={restockAddQty}
                  onChange={(e) => setRestockAddQty(e.target.value)}
                  placeholder="Add Quantity"
                  className="px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  value={restockMinThreshold}
                  onChange={(e) => setRestockMinThreshold(e.target.value)}
                  placeholder="Min Alert Threshold"
                  className="px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
                />
                <input
                  type="date"
                  value={restockExpiry}
                  onChange={(e) => setRestockExpiry(e.target.value)}
                  aria-label="Expiry date (optional)"
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                >
                  Record Incoming Stock
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-4">
              {supplyHubs.length === 0 ? (
                <section className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                  No supply depots registered yet.
                </section>
              ) : (
                supplyHubs.map((hub) => (
                  <section
                    key={hub.id}
                    className="bg-white border border-slate-200 rounded-xl p-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <h2 className="font-display text-base font-bold text-navy-950">
                          {hub.name}
                        </h2>
                        <p className="text-xs text-slate-500">
                          {hub.address} · Coordinator: {hub.coordinatorName} ({hub.contactPhone})
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          hub.readinessStatus === 'critical_deficit'
                            ? 'text-red-700'
                            : hub.readinessStatus === 'low_stock'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {hub.readinessStatus === 'critical_deficit'
                          ? 'Critical Deficit'
                          : hub.readinessStatus === 'low_stock'
                          ? 'Low Stock'
                          : 'Nominal'}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {hub.items.map((item) => {
                        const belowMin = item.quantityAvailable < item.minimumThreshold;
                        const expBadge = getExpiryBadge(item.expiryDate);
                        return (
                          <div
                            key={item.sku}
                            className={`p-3 rounded-lg border flex items-center justify-between gap-3 text-xs ${
                              belowMin
                                ? 'bg-red-50/40 border-red-200'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="space-y-1">
                              <p className="font-semibold text-navy-950">{item.name}</p>
                              <p className="text-[11px] text-teal-800 font-medium">
                                {CATEGORY_LABEL_MAP[item.category || 'other'] || 'Relief Supply'}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {item.sku} · Min: {item.minimumThreshold}
                              </p>
                              {belowMin && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                                  <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                  Shortage Alert
                                </span>
                              )}
                              {expBadge && (
                                <span
                                  className={`inline-block ml-1 px-1.5 py-0.5 text-[10px] font-medium rounded border ${expBadge.tone}`}
                                >
                                  {expBadge.text}
                                </span>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <p
                                className={`font-mono font-bold text-sm tabular-nums ${
                                  belowMin ? 'text-red-700' : 'text-navy-950'
                                }`}
                              >
                                {item.quantityAvailable}
                              </p>
                              <p className="text-xs text-slate-500">{item.unit}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))
              )}
            </div>

            {/* Supply Transfer Form */}
            <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="font-display text-base font-bold text-navy-950 pb-3 border-b border-slate-100">
                Allocate & Dispatch Stock
              </h2>
              <form onSubmit={handleAllocate} className="mt-4 space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Source Depot
                  </label>
                  <select
                    value={allocHubId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setAllocHubId(nextId);
                      const nextHub = supplyHubs.find((h) => h.id === nextId);
                      if (nextHub?.items[0]) setAllocSku(nextHub.items[0].sku);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {supplyHubs.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Supply Item
                  </label>
                  <select
                    value={allocSku}
                    onChange={(e) => setAllocSku(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {selectedHub?.items.map((item) => (
                      <option key={item.sku} value={item.sku}>
                        {item.name} ({item.quantityAvailable} avail.)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Quantity
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={allocQty}
                      onChange={(e) => setAllocQty(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Target District
                    </label>
                    <input
                      type="text"
                      list="coord-india-districts"
                      value={allocDistrict}
                      onChange={(e) => setAllocDistrict(e.target.value)}
                      placeholder="Any Indian District"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Shelter / Delivery Location (Optional)
                  </label>
                  <input
                    type="text"
                    value={allocDeliveryLoc}
                    onChange={(e) => setAllocDeliveryLoc(e.target.value)}
                    placeholder="Relief camp, ward shelter, or address"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Assign Volunteer for Distribution (Optional)
                  </label>
                  <select
                    value={allocVolunteerId}
                    onChange={(e) => setAllocVolunteerId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">General regional dispatch</option>
                    {volunteers.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.fullName} ({v.callSign} · {v.district})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={busy || !selectedHub || !isAdmin}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  {isAdmin ? 'Authorize Supply Dispatch' : 'Admin Approval Required'}
                </button>
              </form>

              {isAdmin && selectedHub && apiConfig.mode === 'live_flask' && (
                <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-semibold text-navy-900">
                    Depot Inspection Photo (<span className="font-mono">resources/</span>)
                  </p>
                  <MediaUploadControl
                    apiConfig={apiConfig}
                    category="resources"
                    entityType="resource"
                    entityId={selectedHub.id}
                    uploadLabel="Upload Depot Photo"
                    onUploaded={(asset) =>
                      setFeedback(
                        `Uploaded depot verification image (${asset.originalFilename}) for ${selectedHub.name}.`
                      )
                    }
                  />
                </div>
              )}
            </aside>
            </div>
          </div>
        ) : activeTab === 'requests' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {resourceRequests.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No resource requests submitted yet. Use the form to submit a relief supply request.
                </div>
              ) : (
                resourceRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-teal-700">{req.sku}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-navy-950">{req.targetDistrict}</span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase font-semibold text-slate-500">{req.status}</span>
                      </div>
                      <p className="text-sm font-bold text-navy-950">
                        {req.quantityRequested}x {req.itemName}
                      </p>
                      {req.notes && <p className="text-slate-600">{req.notes}</p>}
                    </div>
                    {isAdmin && req.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewRequest(req.id, 'approved')}
                          className="px-3 py-1.5 font-semibold bg-teal-700 text-white rounded-md hover:bg-teal-800 disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewRequest(req.id, 'rejected')}
                          className="px-3 py-1.5 font-semibold border border-red-200 text-red-700 rounded-md hover:bg-red-50 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                    {isAdmin && req.status === 'approved' && (
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy || !selectedHub}
                          onClick={() => void handleReviewRequest(req.id, 'fulfilled')}
                          className="px-3 py-1.5 font-semibold bg-navy-900 text-white rounded-md hover:bg-navy-800 disabled:opacity-50"
                        >
                          Fulfill
                        </button>
                        <span className="text-[10px] text-slate-500">
                          {selectedHub ? `Deducts stock from ${selectedHub.name}` : 'Select a depot to fulfill'}
                        </span>
                      </div>
                    )}
                  </div>
                ))
              )}
            </section>

            <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="font-display text-base font-bold text-navy-950 pb-3 border-b border-slate-100">
                Submit Resource Request
              </h2>
              <form onSubmit={handleCreateRequest} className="mt-4 space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Resource Category
                  </label>
                  <select
                    value={reqCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as ResourceCategory;
                      setReqCategory(nextCat);
                      if (nextCat === 'food') {
                        setReqSku('FOOD-PKT');
                        setReqItemName('Food Packets & Cooked Meals');
                      } else if (nextCat === 'water') {
                        setReqSku('WATER-20L');
                        setReqItemName('20L Potable Water Canisters');
                      } else if (nextCat === 'medicine' || nextCat === 'medical_aid') {
                        setReqSku('MED-FIRSTAID');
                        setReqItemName('Medicines & First Aid Kit');
                      } else if (nextCat === 'clothing_shelter') {
                        setReqSku('BLANKET-KIT');
                        setReqItemName('Blankets, Clothing & Shelter Tarps');
                      } else if (nextCat === 'rescue_transport') {
                        setReqSku('RESCUE-BOAT');
                        setReqItemName('Rescue & Transportation Support');
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {RESOURCE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">SKU</label>
                    <input
                      type="text"
                      value={reqSku}
                      onChange={(e) => setReqSku(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Quantity</label>
                    <input
                      type="number"
                      min={1}
                      value={reqQty}
                      onChange={(e) => setReqQty(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Item Name</label>
                  <input
                    type="text"
                    value={reqItemName}
                    onChange={(e) => setReqItemName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">District</label>
                    <input
                      type="text"
                      list="coord-india-districts"
                      value={reqDistrict}
                      onChange={(e) => setReqDistrict(e.target.value)}
                      placeholder="Any Indian District"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                    <datalist id="coord-india-districts">
                      {DISTRICT_NAMES.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Urgency</label>
                    <select
                      value={reqUrgency}
                      onChange={(e) => setReqUrgency(e.target.value as IncidentSeverity)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="critical">Critical</option>
                      <option value="high">High</option>
                      <option value="moderate">Moderate</option>
                      <option value="low">Low</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Delivery / Collection Location
                  </label>
                  <input
                    type="text"
                    value={reqDeliveryAddress}
                    onChange={(e) => setReqDeliveryAddress(e.target.value)}
                    placeholder="Shelter hall, ward landmark, or pickup point"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={reqNotes}
                    onChange={(e) => setReqNotes(e.target.value)}
                    placeholder="Dietary, medical, or family count details..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50"
                >
                  Submit Resource Request
                </button>
              </form>
            </aside>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-navy-950">
                  Authorized Supply Distributions ({allocations.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Volunteers track collection and confirm delivery quantities with optional completion photos.
                </p>
              </div>
              {allocations.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No supply distributions recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {allocations.map((alloc) => (
                    <div
                      key={alloc.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-teal-700">
                          {alloc.sku} · {alloc.quantity} units
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold uppercase text-[11px] ${
                            alloc.status === 'delivered'
                              ? 'bg-emerald-700 text-white'
                              : alloc.status === 'in_transit'
                              ? 'bg-amber-600 text-white'
                              : 'bg-navy-900 text-white'
                          }`}
                        >
                          {alloc.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="font-semibold text-navy-950">
                        From {alloc.hubName || 'Depot'} → {alloc.deliveryLocation || alloc.targetDistrict}
                      </p>
                      {alloc.assignedVolunteerName && (
                        <p className="text-slate-600">
                          Assigned Volunteer: <strong>{alloc.assignedVolunteerName}</strong>
                        </p>
                      )}
                      {alloc.status !== 'delivered' &&
                        (isAdmin || isVolunteer) &&
                        apiConfig.mode === 'live_flask' && (
                          <div className="pt-2 border-t border-slate-200 space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="number"
                                min={0}
                                max={alloc.quantity}
                                value={distQtyById[alloc.id] ?? String(alloc.quantity)}
                                onChange={(e) =>
                                  setDistQtyById((prev) => ({
                                    ...prev,
                                    [alloc.id]: e.target.value,
                                  }))
                                }
                                placeholder="Qty distributed"
                                className="px-2.5 py-1.5 border border-slate-300 rounded bg-white tabular-nums"
                              />
                              <button
                                type="button"
                                disabled={busy || alloc.status === 'in_transit'}
                                onClick={() =>
                                  void handleUpdateDistribution(alloc.id, 'in_transit')
                                }
                                className="px-3 py-1.5 font-semibold bg-amber-600 text-white rounded hover:bg-amber-700 disabled:opacity-50"
                              >
                                Mark In Transit
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleUpdateDistribution(alloc.id, 'delivered')
                                }
                                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 font-semibold bg-teal-700 text-white rounded hover:bg-teal-800 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Confirm Delivered
                              </button>
                            </div>
                            <MediaUploadControl
                              apiConfig={apiConfig}
                              category="volunteers"
                              uploadLabel="Attach Delivery Photo (Optional)"
                              onUploaded={(asset) =>
                                setDistAssetById((prev) => ({
                                  ...prev,
                                  [alloc.id]: asset.id,
                                }))
                              }
                            />
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-navy-950">
                Stock Transaction History
              </h2>
              {user?.role !== 'admin' ? (
                <p className="text-xs text-slate-500">
                  Full depot incoming/outgoing transaction ledgers are restricted to administrators.
                </p>
              ) : stockTxs.length === 0 ? (
                <p className="text-xs text-slate-500">No inventory movements logged yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto text-xs">
                  {stockTxs.map((tx) => (
                    <div key={tx.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-navy-950">
                          {tx.sku} ({tx.hubName})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {tx.notes || tx.transactionType.replace('_', ' ')} · Bal:{' '}
                          {tx.balanceAfter}
                        </p>
                        {tx.createdAt && (
                          <p className="text-[10px] text-slate-400">
                            {formatTimeAgo(tx.createdAt)}
                          </p>
                        )}
                      </div>
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          tx.quantityDelta >= 0 ? 'text-teal-700' : 'text-amber-700'
                        }`}
                      >
                        {tx.quantityDelta >= 0 ? `+${tx.quantityDelta}` : tx.quantityDelta}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
};
